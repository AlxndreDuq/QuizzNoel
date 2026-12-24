import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import QRCode from 'qrcode';
import { CHOICE_STYLES, formatSeconds } from '../core/choices';
import { Countdown, GameSocket } from '../core/game-socket';
import type { QuestionView, TvState } from '../core/models';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];
/** Adresses internes de Docker : inutilisables depuis un téléphone. */
const DOCKER_RANGE = /^172\.(1[6-9]|2\d|3[01])\./;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Étoiles décoratives : position, taille et vitesse tirées au hasard une fois pour toutes. */
const STARS = Array.from({ length: 40 }, () => {
  const fall = rand(9, 20);
  return {
    left: rand(0, 100),
    size: rand(0.5, 1.4),
    fall,
    sway: rand(2.5, 5),
    // Délai négatif : l'écran est déjà rempli d'étoiles dès l'affichage.
    delay: -rand(0, fall),
    opacity: rand(0.35, 0.85),
    gold: Math.random() < 0.6,
    char: Math.random() < 0.7 ? '✦' : '★',
  };
});

@Component({
  selector: 'app-tv',
  templateUrl: './tv.component.html',
  styleUrl: './tv.component.scss',
})
export class TvComponent {
  private readonly http = inject(HttpClient);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  readonly game = new GameSocket<TvState>('tv');
  readonly countdown = new Countdown();
  readonly styles = CHOICE_STYLES;
  readonly formatSeconds = formatSeconds;
  readonly stars = STARS;

  /** Les navigateurs bloquent le son tant qu'on n'a pas interagi avec la page. */
  readonly unlocked = signal(false);
  readonly joinUrl = signal<string | null>(null);
  readonly qrCode = signal<string | null>(null);

  readonly state = this.game.state;
  readonly question = computed(() => this.state()?.question ?? null);
  readonly connectedCount = computed(() => this.state()?.players.filter((p) => p.connected).length ?? 0);
  readonly missingNames = computed(() => this.state()?.pause.missing.map((m) => m.name).join(', ') ?? '');
  readonly timerPct = computed(() => {
    const t = this.question()?.timer;
    return t ? (this.countdown.remainingMs() / t.durationMs) * 100 : 0;
  });

  private readonly mediaEl = viewChild<ElementRef<HTMLMediaElement>>('media');
  private lastRestartSeq = -1;
  private lastMediaRq = -1;
  private readyRq = -1;

  constructor() {
    effect(() => this.countdown.sync(this.question()?.timer));
    effect(() => this.syncMedia());
    this.findJoinUrl();
    afterNextRender(() => this.watchFit());
  }

  half(n: number) {
    return Math.ceil(n / 2);
  }

  /** Question avec image ou vidéo : mise en page centrée sur le média. */
  isVisual(q: QuestionView) {
    return !!q.mediaUrl && (q.mediaType === 'image' || q.mediaType === 'video');
  }

  unlock() {
    this.unlocked.set(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
  }

  /** Média chargé : le serveur peut débloquer le chrono / l'extrait. */
  mediaLoaded() {
    const q = this.question();
    if (!q || this.readyRq === q.rqId) return;
    this.readyRq = q.rqId;
    this.game.socket.emit('tv:mediaReady', { rqId: q.rqId });
  }

  mediaEnded() {
    const q = this.question();
    if (q?.media) this.game.socket.emit('tv:mediaEnded', { rqId: q.rqId, restartSeq: q.media.restartSeq });
  }

  private syncMedia() {
    const q = this.question();
    const el = this.mediaEl()?.nativeElement;
    const paused = this.state()?.pause.paused ?? false;
    if (!q?.media || !el) return;
    if (q.rqId !== this.lastMediaRq) {
      this.lastMediaRq = q.rqId;
      this.lastRestartSeq = 0;
      if (this.readyRq !== q.rqId && el.readyState >= 4) this.mediaLoaded();
    }
    if (q.media.restartSeq !== this.lastRestartSeq) {
      this.lastRestartSeq = q.media.restartSeq;
      el.currentTime = 0;
    }
    if (q.media.status === 'playing' && !paused) el.play().catch(() => {});
    else if (q.media.status !== 'ended') el.pause();
  }

  /** Réajuste la taille du texte à chaque changement de contenu ou de taille d'écran. */
  private watchFit() {
    const host = this.host.nativeElement;
    let frame = 0;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        this.fitToScreen();
      });
    };
    const mutations = new MutationObserver(schedule);
    mutations.observe(host, { childList: true, subtree: true, characterData: true });
    const resize = new ResizeObserver(schedule);
    resize.observe(host);
    // Les images et vidéos changent de taille une fois chargées.
    host.addEventListener('load', schedule, true);
    host.addEventListener('loadedmetadata', schedule, true);
    schedule();
    this.destroyRef.onDestroy(() => {
      mutations.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
    });
  }

  /** Pas de défilement sur la télé : si le contenu dépasse 100vh, on réduit la police (--fit). */
  private fitToScreen() {
    const main = this.host.nativeElement.querySelector<HTMLElement>(':scope > main');
    if (!main) return;
    const overflows = () => main.scrollHeight > main.clientHeight + 1 || main.scrollWidth > main.clientWidth + 1;
    main.style.setProperty('--fit', '1');
    if (!overflows()) return;
    let lo = 0.3;
    let hi = 1;
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2;
      main.style.setProperty('--fit', String(mid));
      if (overflows()) hi = mid;
      else lo = mid;
    }
    main.style.setProperty('--fit', String(lo));
  }

  /**
   * Adresse des joueurs pour le QR code (http://<IP-du-PC>:3000, sans /tele).
   * Ouverte via l'IP, la télé connaît déjà la bonne adresse. Ouverte via localhost, on la demande
   * au serveur, régulièrement : il peut l'apprendre plus tard (premier appareil connecté via l'IP).
   */
  private findJoinUrl() {
    if (!LOCAL_HOSTS.includes(location.hostname)) {
      this.setJoinUrl(location.origin);
      return;
    }
    const ask = () =>
      this.http.get<{ publicUrl: string | null; port: number; addresses: string[] }>('/api/network').subscribe({
        next: (net) => {
          const ip = net.addresses.find((a) => !DOCKER_RANGE.test(a));
          this.setJoinUrl(net.publicUrl ?? (ip ? `http://${ip}:${location.port || net.port}` : null));
        },
        error: () => {},
      });
    ask();
    const timer = setInterval(ask, 5000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  private async setJoinUrl(url: string | null) {
    if (!url || url === this.joinUrl()) return;
    this.joinUrl.set(url);
    this.qrCode.set(await QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#2b1d14', light: '#ffffff' } }));
  }
}
