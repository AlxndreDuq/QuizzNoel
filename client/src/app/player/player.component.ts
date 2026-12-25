import { Component, computed, effect, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import NoSleep from 'nosleep.js';
import { CHOICE_STYLES, formatSeconds } from '../core/choices';
import { Countdown, GameSocket } from '../core/game-socket';
import type { PlayerState, PlayerSummary } from '../core/models';

const STORAGE_ID = 'quizz.playerId';
const STORAGE_TOKEN = 'quizz.token';

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Stockage indisponible (navigation privée) : il faudra resélectionner son nom après une coupure.
  }
}

@Component({
  selector: 'app-player',
  imports: [FormsModule],
  templateUrl: './player.component.html',
  styleUrl: './player.component.scss',
})
export class PlayerComponent {
  readonly game = new GameSocket<PlayerState>('player');
  readonly countdown = new Countdown();
  readonly styles = CHOICE_STYLES;
  readonly formatSeconds = formatSeconds;

  readonly name = signal('');
  readonly error = signal('');
  readonly busy = signal(false);
  readonly replaced = signal(false);

  readonly state = this.game.state;
  readonly joined = computed(() => {
    const s = this.state();
    return s?.joined ? s : null;
  });
  readonly lobbyPlayers = computed<PlayerSummary[]>(() => {
    const s = this.state();
    return s && !s.joined ? s.players : [];
  });
  readonly slots = computed(() => {
    const q = this.joined()?.question;
    return q ? this.styles.slice(0, q.choiceCount).map((style, i) => ({ ...style, i })) : [];
  });
  readonly betweenQuestions = computed(() => {
    const phase = this.joined()?.phase;
    return phase !== 'question' && phase !== 'reveal';
  });
  readonly canAnswer = computed(() => {
    const s = this.joined();
    const q = s?.question;
    return !!q && !s.paused && q.open && q.mediaReady && q.answeredSlot === null;
  });

  private readonly noSleep = new NoSleep();

  constructor() {
    const socket = this.game.socket;
    socket.on('connect', () => this.autoClaim());
    socket.on('player:reset', () => this.forget());
    socket.on('player:replaced', () => this.replaced.set(true));
    effect(() => this.countdown.sync(this.joined()?.question?.timer));

    // L'écran doit rester allumé pendant les manches ; les navigateurs exigent un premier appui pour l'autoriser.
    const enable = () => {
      this.keepAwake();
      document.removeEventListener('click', enable);
    };
    document.addEventListener('click', enable);
  }

  private keepAwake() {
    if (!this.noSleep.isEnabled) this.noSleep.enable().catch(() => {});
  }

  private async autoClaim() {
    const playerId = Number(readStorage(STORAGE_ID));
    if (!playerId) return;
    const res = await this.game.emit('player:claim', { playerId, token: readStorage(STORAGE_TOKEN) });
    if (!res.ok) {
      this.forget();
      this.error.set(res.error ?? '');
    }
  }

  private remember(playerId?: number, token?: string) {
    writeStorage(STORAGE_ID, playerId ? String(playerId) : null);
    writeStorage(STORAGE_TOKEN, token ?? null);
  }

  private forget() {
    this.remember();
  }

  async join() {
    this.keepAwake();
    this.busy.set(true);
    const res = await this.game.emit('player:join', { name: this.name() });
    this.busy.set(false);
    if (res.ok) {
      this.remember(res.playerId, res.token);
      this.error.set('');
    } else this.error.set(res.error ?? '');
  }

  async claim(p: PlayerSummary) {
    this.keepAwake();
    this.busy.set(true);
    const res = await this.game.emit('player:claim', { playerId: p.id, token: readStorage(STORAGE_TOKEN) });
    this.busy.set(false);
    if (res.ok) {
      this.remember(res.playerId, res.token);
      this.error.set('');
    } else this.error.set(res.error ?? '');
  }

  logout() {
    this.game.socket.emit('player:logout');
    this.forget();
  }

  reconnect() {
    this.replaced.set(false);
    this.autoClaim();
  }

  async answer(slot: number) {
    if (!this.canAnswer()) return;
    navigator.vibrate?.(40);
    const res = await this.game.emit('player:answer', { slot });
    if (!res.ok) this.error.set(res.error ?? '');
  }

  /** Blindtest : le premier qui buzze prend la main. */
  async buzz() {
    if (this.joined()?.question?.buzz?.state !== 'ready' || this.joined()?.paused) return;
    navigator.vibrate?.(80);
    const res = await this.game.emit('player:buzz', {});
    if (!res.ok) this.error.set(res.error ?? '');
  }

  seconds(ms: number | null) {
    return ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`;
  }
}
