import { Component, computed, effect, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CHOICE_STYLES, formatSeconds } from '../core/choices';
import { Countdown, GameSocket } from '../core/game-socket';
import type { PresenterPlayer, PresenterState, QuestionView } from '../core/models';

interface Toast {
  id: number;
  text: string;
}

@Component({
  selector: 'app-presenter',
  imports: [FormsModule],
  templateUrl: './presenter.component.html',
  styleUrl: './presenter.component.scss',
})
export class PresenterComponent {
  readonly game = new GameSocket<PresenterState>('presenter');
  readonly countdown = new Countdown();
  readonly styles = CHOICE_STYLES;
  readonly formatSeconds = formatSeconds;

  readonly state = this.game.state;
  readonly question = computed(() => this.state()?.question ?? null);
  readonly inRound = computed(() => !!this.state()?.round);
  readonly answeredCount = computed(() => this.state()?.players.filter((p) => p.answered).length ?? 0);
  readonly connectedCount = computed(() => this.state()?.players.filter((p) => p.connected).length ?? 0);
  /** Image ou vidéo : peut être agrandie sur la télé. */
  hasVisualMedia(q: QuestionView) {
    return !!q.mediaUrl && (q.mediaType === 'image' || q.mediaType === 'video');
  }

  readonly isLastQuestion = computed(() => {
    const q = this.question();
    return !!q && q.index + 1 === q.total;
  });

  readonly menuOpen = signal(false);
  readonly error = signal('');
  readonly toasts = signal<Toast[]>([]);
  /** Action en attente de confirmation (« endRound », « finishGame »). */
  readonly confirming = signal<string | null>(null);

  readonly themeId = signal<number | null>(null);
  readonly count = signal(10);
  readonly adjustAmounts: Record<number, number | null> = {};

  private toastId = 0;

  constructor() {
    effect(() => this.countdown.sync(this.question()?.timer));
    this.game.socket.on('presenter:answered', ({ name }: { name: string }) => this.toast(`${name} a répondu`));
    this.game.socket.on('presenter:buzzed', ({ name }: { name: string }) => {
      this.toast(`🔔 ${name} a buzzé`);
      navigator.vibrate?.(120);
    });
  }

  private toast(text: string) {
    const id = ++this.toastId;
    this.toasts.update((t) => [...t.slice(-3), { id, text }]);
    setTimeout(() => this.toasts.update((t) => t.filter((x) => x.id !== id)), 2500);
  }

  async act(type: string, payload: Record<string, unknown> = {}) {
    this.confirming.set(null);
    const res = await this.game.emit('presenter:action', { type, ...payload });
    this.error.set(res.ok ? '' : res.error ?? 'Erreur');
    return res.ok;
  }

  ask(action: string) {
    this.confirming.set(action);
  }

  startRound() {
    this.act('startRound', { themeId: this.themeId(), count: this.count() });
  }

  async adjust(p: PresenterPlayer, sign: 1 | -1) {
    const amount = Math.abs(Number(this.adjustAmounts[p.id] ?? 0));
    if (!amount) {
      this.error.set('Indique un nombre de points.');
      return;
    }
    if (await this.act('adjust', { playerId: p.id, amount: sign * amount })) {
      this.adjustAmounts[p.id] = null;
      this.toast(`${sign > 0 ? '+' : '−'}${amount} pts pour ${p.name}`);
    }
  }
}
