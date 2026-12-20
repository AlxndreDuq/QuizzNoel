import { DestroyRef, inject, signal } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import type { ActionResult } from './models';

export type Role = 'tv' | 'presenter' | 'player';

/**
 * Connexion Socket.IO d'une interface. Le serveur envoie l'état complet (`state`) après chaque changement :
 * l'interface n'a qu'à l'afficher. À créer dans le constructeur d'un composant (utilise `inject`).
 */
export class GameSocket<T> {
  readonly state = signal<T | null>(null);
  readonly connected = signal(false);
  readonly socket: Socket;

  constructor(role: Role) {
    this.socket = io({ auth: { role }, transports: ['websocket', 'polling'] });
    this.socket.on('connect', () => this.connected.set(true));
    this.socket.on('disconnect', () => this.connected.set(false));
    this.socket.on('state', (s: T) => this.state.set(s));
    inject(DestroyRef).onDestroy(() => this.socket.disconnect());
  }

  emit(event: string, payload?: unknown): Promise<ActionResult> {
    return new Promise((resolve) => {
      this.socket.timeout(8000).emit(event, payload, (err: unknown, res: ActionResult) =>
        resolve(err ? { ok: false, error: 'Le serveur ne répond pas.' } : res));
    });
  }
}

/**
 * Compte à rebours local : le serveur envoie le temps restant, on le décompte ici
 * (horloge locale, donc pas de souci de décalage d'heure entre appareils).
 */
export class Countdown {
  private deadline = 0;
  private running = false;
  private frozenMs = 0;
  readonly remainingMs = signal(0);

  constructor() {
    const id = setInterval(() => this.tick(), 100);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }

  sync(timer: { remainingMs: number; running: boolean } | null | undefined) {
    if (!timer) {
      this.running = false;
      this.frozenMs = 0;
    } else {
      this.running = timer.running;
      this.frozenMs = timer.remainingMs;
      this.deadline = performance.now() + timer.remainingMs;
    }
    this.tick();
  }

  private tick() {
    this.remainingMs.set(this.running ? Math.max(0, this.deadline - performance.now()) : this.frozenMs);
  }
}
