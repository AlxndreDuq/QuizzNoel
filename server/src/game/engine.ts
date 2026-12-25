import crypto from 'crypto';
import type { Server, Socket } from 'socket.io';
import { getSettings, prisma } from '../db';
import { computeFinalRanking, computeRoundRanking, computeStats, computeTotals } from './stats';
import type {
  Award, BlindView, BuzzState, MediaStatus, MediaType, Phase, PlayerState, PlayerStats, PlayerSummary, PresenterState,
  QuestionKind, QuestionView, RankingRow, RoundResults, TimerView, TvState,
} from './types';

type Result = { ok: true; [key: string]: unknown } | { ok: false; error: string };
const ok = (extra: Record<string, unknown> = {}): Result => ({ ok: true, ...extra });
const fail = (error: string): Result => ({ ok: false, error });

interface LivePlayer {
  id: number;
  name: string;
  token: string;
  sockets: Set<string>;
}

interface PendingAnswer {
  slot: number;
  correct: boolean;
  rank: number | null;
  basePoints: number;
  bonusPoints: number;
  responseMs: number;
}

/** État du buzzer d'une question blindtest. */
interface BlindState {
  songTitle: string;
  songArtist: string | null;
  /** Joueur qui a la main : les autres buzzers sont bloqués et la musique est en pause. */
  buzzerId: number | null;
  /** Joueur qui vient d'avoir la main : il ne peut pas rebuzzer tant qu'un autre joueur n'a pas buzzé. */
  lockedOutId: number | null;
  titleBy: number | null;
  artistBy: number | null;
  /** Joueurs ayant buzzé (ordre du premier buzz) → temps jusqu'à ce premier buzz. */
  firstBuzz: Map<number, number>;
}

/** Blindtest : le titre rapporte les points de base, l'artiste 50 % de plus. */
const artistPoints = (basePoints: number) => Math.round(basePoints / 2);

interface CurrentQuestion {
  rqId: number;
  kind: QuestionKind;
  index: number;
  total: number;
  themeName: string;
  text: string;
  choices: string[];
  correctSlot: number;
  mediaType: MediaType | null;
  mediaUrl: string | null;
  mediaReady: boolean;
  launched: boolean;
  open: boolean;
  /** null pour les questions vidéo / audio (pas de chrono). */
  timer: { durationMs: number; remainingMs: number; endsAt: number | null } | null;
  media: { status: MediaStatus; restartSeq: number } | null;
  /** Image / vidéo mise en avant sur la télé par le présentateur (énoncé et réponses masqués). */
  mediaFocus: boolean;
  answers: Map<number, PendingAnswer>;
  blind: BlindState | null;
  correctCount: number;
  scoring: { basePoints: number; bonus: number[] };
  /** Pour le temps de réponse : instant d'ouverture des réponses et temps passé en pause depuis. */
  openedAt: number;
  pausedMs: number;
}

/** Les phases pendant lesquelles une manche est en cours : une déconnexion y met la partie en pause. */
const ROUND_PHASES: Phase[] = ['question', 'reveal'];

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Moteur de la partie : tout l'état « en direct » est en mémoire ici, et seul ce qui doit durer
 * (joueurs, manches, questions jouées, réponses, bonus / malus) est écrit en base.
 * Après chaque changement, `broadcast()` renvoie à chaque client l'état qui le concerne.
 */
export class GameEngine {
  private io!: Server;
  private gameId = 0;
  private phase: Phase = 'lobby';
  private players = new Map<number, LivePlayer>();
  private scores = new Map<number, number>();
  /** Points de chaque joueur sur la manche en cours, ou sur la dernière manche jouée (affichés au présentateur). */
  private roundScores = new Map<number, number>();
  private roundScoresNumber: number | null = null;
  private round: { id: number; number: number; themeId: number; themeName: string; rqIds: number[] } | null = null;
  private cur: CurrentQuestion | null = null;
  private manualPause = false;
  private missing = new Set<number>();
  private pausedAt: number | null = null;
  private timerHandle: NodeJS.Timeout | null = null;
  private roundResults: RoundResults | null = null;
  /** Manche affichée sur l'écran de classement de manche (déjà terminée, donc this.round est null). */
  private resultsRoundId: number | null = null;
  private finalRanking: RankingRow[] | null = null;
  private awards: Award[] | null = null;
  private playerStats = new Map<number, PlayerStats>();
  private themes: { id: number; name: string; available: number }[] = [];

  async init(io: Server) {
    this.io = io;
    const game = (await prisma.game.findFirst({ where: { status: 'active' }, orderBy: { id: 'desc' } }))
      ?? (await prisma.game.create({ data: {} }));
    this.gameId = game.id;

    // Une manche restée « en cours » (redémarrage du serveur) est clôturée.
    const stale = await prisma.round.findMany({ where: { gameId: game.id, status: 'playing' } });
    for (const r of stale) {
      await prisma.roundQuestion.deleteMany({ where: { roundId: r.id, playedAt: null } });
      await prisma.round.update({ where: { id: r.id }, data: { status: 'finished' } });
    }

    const players = await prisma.player.findMany({ where: { gameId: game.id } });
    for (const p of players) this.players.set(p.id, { id: p.id, name: p.name, token: p.token, sockets: new Set() });
    this.scores = await computeTotals(game.id);
    await this.refreshThemes();
  }

  // ───────────────────────── Connexions ─────────────────────────

  handleConnection(socket: Socket) {
    const role = String(socket.handshake.auth?.role ?? '');
    if (role === 'tv') {
      socket.join('tv');
      socket.on('tv:mediaReady', (p: { rqId: number }) => this.onMediaReady(p?.rqId));
      socket.on('tv:mediaEnded', (p: { rqId: number; restartSeq: number }) => this.onMediaEnded(p?.rqId, p?.restartSeq));
      socket.emit('state', this.tvState());
    } else if (role === 'presenter') {
      socket.join('presenter');
      socket.on('presenter:action', async (payload: { type: string; [k: string]: unknown }, ack?: (r: Result) => void) => {
        let result: Result;
        try {
          result = await this.presenterAction(payload ?? { type: '' });
        } catch (e) {
          console.error(e);
          result = fail('Erreur inattendue du serveur.');
        }
        ack?.(result);
        this.broadcast();
      });
      socket.emit('state', this.presenterState());
    } else if (role === 'player') {
      socket.on('player:join', (p: { name: string }, ack?: (r: Result) => void) =>
        this.join(socket, p?.name).then((r) => ack?.(r)));
      socket.on('player:claim', (p: { playerId: number; token?: string }, ack?: (r: Result) => void) =>
        ack?.(this.claim(socket, p?.playerId, p?.token)));
      socket.on('player:logout', () => {
        this.detach(socket);
        this.broadcast();
      });
      socket.on('player:answer', (p: { slot: number }, ack?: (r: Result) => void) => {
        const r = this.answer(socket.data.playerId, p?.slot);
        ack?.(r);
        this.broadcast();
      });
      socket.on('player:buzz', (_p: unknown, ack?: (r: Result) => void) => {
        const r = this.buzz(socket.data.playerId);
        ack?.(r);
        this.broadcast();
      });
      socket.on('disconnect', () => {
        this.detach(socket);
        this.broadcast();
      });
      socket.emit('state', this.playerState(undefined));
    }
  }

  private async join(socket: Socket, rawName: unknown): Promise<Result> {
    const name = String(rawName ?? '').trim().replace(/\s+/g, ' ');
    if (!name) return fail('Saisis ton prénom.');
    if (name.length > 20) return fail('Prénom trop long (20 caractères maximum).');
    const taken = [...this.players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (taken) return fail('Ce prénom est déjà pris : sélectionne-le dans la liste.');
    const token = crypto.randomBytes(16).toString('hex');
    const p = await prisma.player.create({ data: { gameId: this.gameId, name, token } });
    this.players.set(p.id, { id: p.id, name: p.name, token, sockets: new Set() });
    this.scores.set(p.id, 0);
    this.attach(socket, p.id);
    this.broadcast();
    return ok({ playerId: p.id, token });
  }

  private claim(socket: Socket, playerId: unknown, token: unknown): Result {
    const p = this.players.get(Number(playerId));
    if (!p) return fail('Joueur introuvable (la partie a peut-être été réinitialisée).');
    const sameDevice = typeof token === 'string' && token === p.token;
    if (p.sockets.size > 0 && !sameDevice) return fail('Ce joueur est déjà connecté sur un autre téléphone.');
    // Même téléphone : l'ancienne connexion (onglet fantôme…) est remplacée.
    for (const id of p.sockets) {
      const old = this.io.sockets.sockets.get(id);
      if (old && old.id !== socket.id) {
        old.data.playerId = undefined;
        old.emit('player:replaced');
      }
    }
    p.sockets.clear();
    this.attach(socket, p.id);
    this.broadcast();
    return ok({ playerId: p.id, token: p.token });
  }

  private attach(socket: Socket, playerId: number) {
    if (socket.data.playerId !== playerId) this.detach(socket);
    socket.data.playerId = playerId;
    this.players.get(playerId)!.sockets.add(socket.id);
    if (this.missing.delete(playerId)) this.updatePause();
  }

  private detach(socket: Socket) {
    const playerId: number | undefined = socket.data.playerId;
    if (playerId === undefined) return;
    socket.data.playerId = undefined;
    const p = this.players.get(playerId);
    if (!p) return;
    p.sockets.delete(socket.id);
    if (p.sockets.size === 0 && ROUND_PHASES.includes(this.phase)) {
      this.missing.add(playerId);
      this.updatePause();
    }
  }

  private isConnected(p: LivePlayer) {
    return p.sockets.size > 0;
  }

  // ───────────────────────── Pause ─────────────────────────

  private isPaused() {
    return this.manualPause || this.missing.size > 0;
  }

  /** À appeler après tout changement de `manualPause` ou `missing`. */
  private updatePause() {
    const paused = this.isPaused();
    const now = Date.now();
    if (paused && this.pausedAt === null) {
      this.pausedAt = now;
      const c = this.cur;
      if (c?.timer?.endsAt) {
        c.timer.remainingMs = Math.max(0, c.timer.endsAt - now);
        c.timer.endsAt = null;
        this.clearTimer();
      }
      if (c?.media?.status === 'playing') c.media.status = 'paused';
    } else if (!paused && this.pausedAt !== null) {
      const c = this.cur;
      if (c) {
        c.pausedMs += now - this.pausedAt;
        if (c.open && c.timer && c.timer.endsAt === null && c.timer.remainingMs > 0) {
          c.timer.endsAt = now + c.timer.remainingMs;
          this.scheduleTimer();
        }
        // Blindtest : si un joueur a la main, la musique reste en pause jusqu'au déblocage des buzzers.
        if (c.media?.status === 'paused' && c.blind?.buzzerId == null) c.media.status = 'playing';
      }
      this.pausedAt = null;
    }
  }

  // ───────────────────────── Chrono ─────────────────────────

  private clearTimer() {
    if (this.timerHandle) clearTimeout(this.timerHandle);
    this.timerHandle = null;
  }

  private scheduleTimer() {
    this.clearTimer();
    const t = this.cur?.timer;
    if (!t?.endsAt) return;
    this.timerHandle = setTimeout(() => {
      this.closeAnswers();
      this.broadcast();
    }, Math.max(0, t.endsAt - Date.now()));
  }

  private closeAnswers() {
    const c = this.cur;
    if (!c) return;
    c.open = false;
    if (c.timer) {
      c.timer.remainingMs = 0;
      c.timer.endsAt = null;
    }
    this.clearTimer();
  }

  private openAnswers() {
    const c = this.cur!;
    c.open = true;
    c.launched = true;
    c.openedAt = Date.now();
    c.pausedMs = 0;
  }

  // ───────────────────────── Réponses ─────────────────────────

  private answer(playerId: number | undefined, rawSlot: unknown): Result {
    const c = this.cur;
    if (playerId === undefined || !this.players.has(playerId)) return fail("Tu n'as pas rejoint la partie.");
    if (this.phase !== 'question' || !c || !c.open) return fail('Les réponses sont fermées.');
    if (this.isPaused()) return fail('La partie est en pause.');
    if (c.answers.has(playerId)) return fail('Tu as déjà répondu.');
    const slot = Number(rawSlot);
    if (!Number.isInteger(slot) || slot < 0 || slot >= c.choices.length) return fail('Réponse invalide.');

    const correct = slot === c.correctSlot;
    const rank = correct ? ++c.correctCount : null;
    c.answers.set(playerId, {
      slot,
      correct,
      rank,
      basePoints: correct ? c.scoring.basePoints : 0,
      bonusPoints: rank !== null ? c.scoring.bonus[rank - 1] ?? 0 : 0,
      responseMs: Math.max(0, Date.now() - c.openedAt - c.pausedMs),
    });
    this.io.to('presenter').emit('presenter:answered', { name: this.players.get(playerId)!.name });

    const connected = [...this.players.values()].filter((p) => this.isConnected(p));
    if (connected.length > 0 && connected.every((p) => c.answers.has(p.id))) this.closeAnswers();
    return ok();
  }

  /** Blindtest : le premier qui buzze prend la main, la musique se met en pause, les autres buzzers sont bloqués. */
  private buzz(playerId: number | undefined): Result {
    const c = this.cur;
    const b = c?.blind;
    if (playerId === undefined || !this.players.has(playerId)) return fail("Tu n'as pas rejoint la partie.");
    if (this.phase !== 'question' || !c || !b) return fail('Pas de buzzer pour cette question.');
    if (!c.open) return fail("Les buzzers ne sont pas ouverts.");
    if (this.isPaused()) return fail('La partie est en pause.');
    if (b.buzzerId !== null) {
      return fail(b.buzzerId === playerId ? 'Tu as déjà la main !' : `${this.players.get(b.buzzerId)!.name} a buzzé avant toi.`);
    }
    if (b.lockedOutId === playerId) return fail("Attends qu'un autre joueur buzze.");

    b.buzzerId = playerId;
    // Quelqu'un d'autre a buzzé : le joueur bloqué peut de nouveau buzzer ensuite.
    b.lockedOutId = null;
    if (!b.firstBuzz.has(playerId)) b.firstBuzz.set(playerId, Math.max(0, Date.now() - c.openedAt - c.pausedMs));
    if (c.media?.status === 'playing') c.media.status = 'paused';
    this.io.to('presenter').emit('presenter:buzzed', { name: this.players.get(playerId)!.name });
    return ok();
  }

  /** Blindtest : transforme les buzz et les points attribués par le présentateur en réponses à enregistrer. */
  private collectBlindAnswers(c: CurrentQuestion) {
    const b = c.blind!;
    let rank = 0;
    for (const [playerId, responseMs] of b.firstBuzz) {
      const title = b.titleBy === playerId;
      const artist = b.artistBy === playerId;
      const correct = title || artist;
      c.answers.set(playerId, {
        slot: -1,
        correct,
        rank: correct ? ++rank : null,
        basePoints: (title ? c.scoring.basePoints : 0) + (artist ? artistPoints(c.scoring.basePoints) : 0),
        bonusPoints: 0,
        responseMs,
      });
    }
  }

  /** Enregistre en base les réponses de la question en cours et met à jour les scores. */
  private async persistAnswers() {
    const c = this.cur;
    if (c?.blind && c.answers.size === 0) this.collectBlindAnswers(c);
    if (!c || c.answers.size === 0) return;
    await prisma.answer.createMany({
      data: [...c.answers.entries()].map(([playerId, a]) => ({ roundQuestionId: c.rqId, playerId, ...a })),
    });
    for (const [playerId, a] of c.answers) {
      this.scores.set(playerId, (this.scores.get(playerId) ?? 0) + a.basePoints + a.bonusPoints);
      this.roundScores.set(playerId, (this.roundScores.get(playerId) ?? 0) + a.basePoints + a.bonusPoints);
    }
  }

  // ───────────────────────── Télé ─────────────────────────

  private onMediaReady(rqId: unknown) {
    const c = this.cur;
    if (!c || c.rqId !== Number(rqId) || c.mediaReady) return;
    c.mediaReady = true;
    this.broadcast();
  }

  private onMediaEnded(rqId: unknown, restartSeq: unknown) {
    const m = this.cur?.media;
    if (!m || this.cur!.rqId !== Number(rqId) || m.restartSeq !== Number(restartSeq)) return;
    if (m.status === 'playing') {
      m.status = 'ended';
      this.broadcast();
    }
  }

  // ───────────────────────── Présentateur ─────────────────────────

  private async presenterAction(p: { type: string; [k: string]: unknown }): Promise<Result> {
    const c = this.cur;
    switch (p.type) {
      case 'startRound':
        return this.startRound(Number(p.themeId), Number(p.count));

      case 'startTimer':
        if (this.phase !== 'question' || !c?.timer) return fail("Pas de chrono pour cette question.");
        if (!c.mediaReady) return fail("L'image n'est pas encore chargée sur la télé.");
        if (this.isPaused()) return fail('La partie est en pause.');
        if (c.open) return fail('Le chrono est déjà lancé.');
        this.openAnswers();
        c.timer.remainingMs = c.timer.durationMs;
        c.timer.endsAt = Date.now() + c.timer.durationMs;
        this.scheduleTimer();
        return ok();

      case 'playMedia':
        if ((this.phase !== 'question' && this.phase !== 'reveal') || !c?.media) return fail("Pas d'extrait pour cette question.");
        if (!c.mediaReady) return fail("L'extrait n'est pas encore chargé sur la télé.");
        if (this.isPaused()) return fail('La partie est en pause.');
        if (c.blind?.buzzerId != null) return fail("Un joueur a la main : débloque d'abord les buzzers.");
        if (this.phase === 'question' && !c.launched) this.openAnswers();
        c.media.status = 'playing';
        c.media.restartSeq++;
        return ok();

      case 'resumeMedia':
        if ((this.phase !== 'question' && this.phase !== 'reveal') || !c?.media) return fail("Pas d'extrait pour cette question.");
        if (this.isPaused()) return fail('La partie est en pause.');
        if (c.blind?.buzzerId != null) return fail("Un joueur a la main : débloque d'abord les buzzers.");
        if (c.media.status !== 'paused') return fail("L'extrait n'est pas en pause.");
        c.media.status = 'playing';
        return ok();

      case 'blindAward': {
        const b = c?.blind;
        if (this.phase !== 'question' || !b) return fail('Pas de blindtest en cours.');
        if (b.buzzerId === null) return fail("Personne n'a la main.");
        const part = p.part === 'artist' ? 'artist' : 'title';
        if (part === 'artist' && !b.songArtist) return fail("Pas d'artiste à trouver pour ce morceau.");
        const key = part === 'title' ? 'titleBy' : 'artistBy';
        const holder = b[key];
        // Un second appui annule (erreur de manipulation).
        if (holder === b.buzzerId) b[key] = null;
        else if (holder !== null) {
          return fail(`${part === 'title' ? 'Le titre' : "L'artiste"} a déjà été trouvé par ${this.players.get(holder)?.name ?? 'un autre joueur'}.`);
        } else b[key] = b.buzzerId;
        return ok();
      }

      case 'blindUnlock': {
        const b = c?.blind;
        if (this.phase !== 'question' || !b) return fail('Pas de blindtest en cours.');
        if (b.buzzerId === null) return fail('Les buzzers sont déjà débloqués.');
        b.lockedOutId = b.buzzerId;
        b.buzzerId = null;
        if (c!.media?.status === 'paused' && !this.isPaused()) c!.media.status = 'playing';
        return ok();
      }

      case 'toggleMediaFocus':
        if ((this.phase !== 'question' && this.phase !== 'reveal') || !c) return fail('Aucune question en cours.');
        if (c.mediaType !== 'image' && c.mediaType !== 'video') return fail("Pas d'image ni de vidéo pour cette question.");
        c.mediaFocus = !c.mediaFocus;
        return ok();

      case 'next':
        return this.next();

      case 'endRound':
        if (!this.round) return fail("Aucune manche en cours.");
        await this.endRound();
        return ok();

      case 'pause':
        this.manualPause = true;
        this.updatePause();
        return ok();

      case 'resume':
        this.manualPause = false;
        this.updatePause();
        return ok();

      case 'skipMissing': {
        const id = Number(p.playerId);
        if (Number.isNaN(id)) this.missing.clear();
        else this.missing.delete(id);
        this.updatePause();
        return ok();
      }

      case 'adjust': {
        const id = Number(p.playerId);
        const amount = Math.trunc(Number(p.amount));
        if (!this.players.has(id)) return fail('Joueur introuvable.');
        if (!amount) return fail('Indique un nombre de points.');
        // Sur l'écran de classement de manche, le bonus / malus compte pour la manche qui vient de finir.
        const roundId = this.round?.id ?? (this.phase === 'roundResults' ? this.resultsRoundId : null);
        await prisma.adjustment.create({ data: { playerId: id, amount, roundId } });
        this.scores.set(id, (this.scores.get(id) ?? 0) + amount);
        if (roundId !== null) this.roundScores.set(id, (this.roundScores.get(id) ?? 0) + amount);
        await this.refreshResults();
        return ok();
      }

      case 'lobby':
        if (this.phase !== 'roundResults') return fail("Impossible depuis cet écran.");
        this.phase = 'lobby';
        return ok();

      case 'finishGame':
        if (this.phase === 'final' || this.phase === 'awards') return fail('La partie est déjà terminée.');
        if (this.round) await this.endRound();
        this.finalRanking = await computeFinalRanking(this.gameId);
        await prisma.game.update({ where: { id: this.gameId }, data: { status: 'finished' } });
        this.phase = 'final';
        return ok();

      default:
        return fail('Action inconnue.');
    }
  }

  private async startRound(themeId: number, count: number): Promise<Result> {
    if (this.round) return fail('Une manche est déjà en cours.');
    if (this.phase === 'final' || this.phase === 'awards') return fail('La partie est terminée.');
    const theme = await prisma.theme.findUnique({ where: { id: themeId } });
    if (!theme) return fail('Choisis une thématique.');
    if (!Number.isInteger(count) || count < 1) return fail('Choisis un nombre de questions.');

    const available = await this.availableQuestionIds(themeId);
    if (available.length === 0) return fail("Il n'y a plus de question disponible sur cette thématique.");
    if (count > available.length) {
      return fail(`Il n'y a que ${available.length} question${available.length > 1 ? 's' : ''} disponible${available.length > 1 ? 's' : ''} sur cette thématique.`);
    }

    const picked = shuffle(available).slice(0, count);
    const questions = await prisma.question.findMany({ where: { id: { in: picked } } });
    const number = (await prisma.round.count({ where: { gameId: this.gameId } })) + 1;
    const round = await prisma.round.create({
      data: {
        gameId: this.gameId,
        themeId,
        number,
        questions: {
          create: picked.map((questionId, position) => {
            const q = questions.find((x) => x.id === questionId)!;
            const indexes = (JSON.parse(q.choices) as string[]).map((_, i) => i);
            // Les questions à 2 choix gardent l'ordre saisi (ex. Vrai / Faux).
            const order = indexes.length === 4 ? shuffle(indexes) : indexes;
            return { questionId, position, choiceOrder: JSON.stringify(order) };
          }),
        },
      },
      include: { questions: { orderBy: { position: 'asc' } } },
    });

    this.round = { id: round.id, number, themeId, themeName: theme.name, rqIds: round.questions.map((q) => q.id) };
    this.roundResults = null;
    this.resultsRoundId = null;
    this.roundScores = new Map();
    this.roundScoresNumber = number;
    this.manualPause = false;
    this.missing.clear();
    this.updatePause();
    await this.showQuestion(0);
    await this.refreshThemes();
    return ok();
  }

  private async showQuestion(index: number) {
    const round = this.round!;
    const rq = await prisma.roundQuestion.update({
      where: { id: round.rqIds[index] },
      data: { playedAt: new Date() },
      include: { question: true },
    });
    const q = rq.question;
    const original = JSON.parse(q.choices) as string[];
    const order = JSON.parse(rq.choiceOrder) as number[];
    const settings = await getSettings();
    const mediaType = (q.mediaType as MediaType | null) ?? null;
    const isPlayable = mediaType === 'video' || mediaType === 'audio';
    const kind: QuestionKind = q.kind === 'blindtest' ? 'blindtest' : 'qcm';

    this.clearTimer();
    this.cur = {
      rqId: rq.id,
      kind,
      index,
      total: round.rqIds.length,
      themeName: round.themeName,
      text: q.text,
      choices: order.map((i) => original[i]),
      correctSlot: order.indexOf(q.correctIndex),
      mediaType,
      mediaUrl: q.mediaFile ? `/media/${q.mediaFile}` : null,
      mediaReady: !q.mediaFile,
      launched: false,
      open: false,
      timer: isPlayable ? null : { durationMs: q.timeLimit * 1000, remainingMs: q.timeLimit * 1000, endsAt: null },
      media: isPlayable ? { status: 'idle', restartSeq: 0 } : null,
      mediaFocus: false,
      answers: new Map(),
      blind: kind === 'blindtest'
        ? {
            songTitle: q.songTitle ?? '',
            songArtist: q.songArtist || null,
            buzzerId: null,
            lockedOutId: null,
            titleBy: null,
            artistBy: null,
            firstBuzz: new Map(),
          }
        : null,
      correctCount: 0,
      scoring: { basePoints: settings.basePoints, bonus: [settings.bonus1, settings.bonus2, settings.bonus3] },
      openedAt: 0,
      pausedMs: 0,
    };
    if (this.pausedAt !== null) this.pausedAt = Date.now();
    this.phase = 'question';
  }

  private async next(): Promise<Result> {
    if (this.phase === 'question') {
      if (this.isPaused()) return fail('La partie est en pause.');
      this.closeAnswers();
      await this.persistAnswers();
      // La bonne réponse doit être visible : on quitte la mise en avant du média.
      if (this.cur) this.cur.mediaFocus = false;
      if (this.cur?.blind) this.cur.blind.buzzerId = null;
      this.phase = 'reveal';
      return ok();
    }
    if (this.phase === 'reveal') {
      if (this.isPaused()) return fail('La partie est en pause.');
      const nextIndex = this.cur!.index + 1;
      if (nextIndex < this.round!.rqIds.length) await this.showQuestion(nextIndex);
      else await this.endRound();
      return ok();
    }
    if (this.phase === 'final') {
      const { perPlayer, awards } = await computeStats(this.gameId);
      this.playerStats = perPlayer;
      this.awards = awards;
      this.phase = 'awards';
      return ok();
    }
    return fail('Rien à passer pour le moment.');
  }

  private async endRound() {
    const round = this.round;
    if (!round) return;
    if (this.phase === 'question' && this.cur) {
      if (this.cur.launched) {
        // Question en cours mais pas encore révélée : ses réponses comptent quand même.
        this.closeAnswers();
        await this.persistAnswers();
      } else {
        // Affichée mais jamais lancée : personne n'a pu répondre, elle retourne dans la réserve.
        await prisma.roundQuestion.update({ where: { id: this.cur.rqId }, data: { playedAt: null } });
      }
    }
    // Les questions tirées mais pas encore jouées retournent dans la réserve.
    await prisma.roundQuestion.deleteMany({ where: { roundId: round.id, playedAt: null } });
    await prisma.round.update({ where: { id: round.id }, data: { status: 'finished' } });
    this.roundResults = { number: round.number, themeName: round.themeName, rows: await computeRoundRanking(round.id) };
    this.resultsRoundId = round.id;
    this.clearTimer();
    this.round = null;
    this.cur = null;
    this.manualPause = false;
    this.missing.clear();
    this.pausedAt = null;
    this.phase = 'roundResults';
    await this.refreshThemes();
  }

  /** Recalcule le classement affiché après un bonus / malus (manche, final, distinctions). */
  private async refreshResults() {
    if (this.phase === 'roundResults' && this.roundResults && this.resultsRoundId !== null) {
      this.roundResults = { ...this.roundResults, rows: await computeRoundRanking(this.resultsRoundId) };
    }
    if (this.phase === 'final' || this.phase === 'awards') {
      this.finalRanking = await computeFinalRanking(this.gameId);
    }
    if (this.phase === 'awards') {
      const { perPlayer, awards } = await computeStats(this.gameId);
      this.playerStats = perPlayer;
      this.awards = awards;
    }
  }

  private async availableQuestionIds(themeId: number): Promise<number[]> {
    const used = await prisma.roundQuestion.findMany({
      where: { round: { gameId: this.gameId } },
      select: { questionId: true },
    });
    const usedIds = new Set(used.map((u) => u.questionId));
    const all = await prisma.question.findMany({ where: { themeId }, select: { id: true } });
    return all.map((q) => q.id).filter((id) => !usedIds.has(id));
  }

  private async refreshThemes() {
    const themes = await prisma.theme.findMany({ orderBy: { name: 'asc' } });
    this.themes = await Promise.all(
      themes.map(async (t) => ({ id: t.id, name: t.name, available: (await this.availableQuestionIds(t.id)).length })),
    );
  }

  // ───────────────────────── Administration ─────────────────────────

  /** Thématique de la manche en cours : on n'y supprime rien en pleine manche. */
  isThemeInPlay(themeId: number) {
    return this.round?.themeId === themeId;
  }

  async onContentChanged() {
    await this.refreshThemes();
    this.broadcast();
  }

  async resetGame() {
    await prisma.game.updateMany({ where: { status: 'active' }, data: { status: 'finished' } });
    const game = await prisma.game.create({ data: {} });
    for (const p of this.players.values()) {
      for (const id of p.sockets) {
        const s = this.io.sockets.sockets.get(id);
        if (s) {
          s.data.playerId = undefined;
          s.emit('player:reset');
        }
      }
    }
    this.clearTimer();
    this.gameId = game.id;
    this.phase = 'lobby';
    this.players.clear();
    this.scores.clear();
    this.roundScores.clear();
    this.roundScoresNumber = null;
    this.round = null;
    this.cur = null;
    this.manualPause = false;
    this.missing.clear();
    this.pausedAt = null;
    this.roundResults = null;
    this.resultsRoundId = null;
    this.finalRanking = null;
    this.awards = null;
    this.playerStats.clear();
    await this.refreshThemes();
    this.broadcast();
  }

  // ───────────────────────── États envoyés aux clients ─────────────────────────

  broadcast() {
    if (!this.io) return;
    this.io.to('tv').emit('state', this.tvState());
    this.io.to('presenter').emit('state', this.presenterState());
    for (const s of this.io.sockets.sockets.values()) {
      if (s.handshake.auth?.role === 'player') s.emit('state', this.playerState(s.data.playerId));
    }
  }

  private summary(p: LivePlayer): PlayerSummary {
    return { id: p.id, name: p.name, connected: this.isConnected(p) };
  }

  private sortedPlayers() {
    return [...this.players.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  private timerView(): TimerView | null {
    const t = this.cur?.timer;
    if (!t) return null;
    const remainingMs = t.endsAt ? Math.max(0, t.endsAt - Date.now()) : t.remainingMs;
    return { durationMs: t.durationMs, remainingMs, running: t.endsAt !== null };
  }

  private summaryOf(id: number | null): PlayerSummary | null {
    const p = id === null ? undefined : this.players.get(id);
    return p ? this.summary(p) : null;
  }

  private blindView(c: CurrentQuestion, withAnswer: boolean): BlindView | null {
    const b = c.blind;
    if (!b) return null;
    return {
      buzzer: this.summaryOf(b.buzzerId),
      lockedOutId: b.lockedOutId,
      titleBy: this.summaryOf(b.titleBy),
      artistBy: this.summaryOf(b.artistBy),
      hasArtist: !!b.songArtist,
      titlePoints: c.scoring.basePoints,
      artistPoints: artistPoints(c.scoring.basePoints),
      songTitle: withAnswer ? b.songTitle : null,
      songArtist: withAnswer ? b.songArtist : null,
    };
  }

  private questionView(withAnswer: boolean): QuestionView | null {
    const c = this.cur;
    if (!c) return null;
    return {
      rqId: c.rqId,
      kind: c.kind,
      index: c.index,
      total: c.total,
      themeName: c.themeName,
      text: c.text,
      choices: c.choices,
      mediaType: c.mediaType,
      mediaUrl: c.mediaUrl,
      mediaReady: c.mediaReady,
      launched: c.launched,
      open: c.open,
      timer: this.timerView(),
      media: c.media ? { ...c.media } : null,
      mediaFocus: c.mediaFocus,
      correctSlot: withAnswer && !c.blind ? c.correctSlot : null,
      blind: this.blindView(c, withAnswer),
    };
  }

  private pauseView() {
    return {
      paused: this.isPaused(),
      manual: this.manualPause,
      missing: [...this.missing].map((id) => this.summary(this.players.get(id)!)),
    };
  }

  tvState(): TvState {
    return {
      phase: this.phase,
      players: this.sortedPlayers().map((p) => this.summary(p)),
      question: this.questionView(this.phase === 'reveal'),
      pause: this.pauseView(),
      roundResults: this.phase === 'roundResults' ? this.roundResults : null,
      finalRanking: this.phase === 'final' || this.phase === 'awards' ? this.finalRanking : null,
      awards: this.phase === 'awards' ? this.awards : null,
    };
  }

  presenterState(): PresenterState {
    return {
      phase: this.phase,
      players: this.sortedPlayers().map((p) => ({
        ...this.summary(p),
        score: this.scores.get(p.id) ?? 0,
        roundScore: this.roundScores.get(p.id) ?? 0,
        // Blindtest : « a répondu » = a buzzé au moins une fois.
        answered: (this.cur?.blind ? this.cur.blind.firstBuzz.has(p.id) : this.cur?.answers.has(p.id)) ?? false,
      })),
      question: this.questionView(true),
      pause: this.pauseView(),
      roundResults: this.roundResults,
      finalRanking: this.finalRanking,
      awards: this.awards,
      themes: this.themes,
      round: this.round ? { number: this.round.number, themeName: this.round.themeName } : null,
      scoreRound: this.roundScoresNumber,
    };
  }

  private buzzState(b: BlindState, open: boolean, playerId: number): BuzzState {
    if (b.buzzerId === playerId) return 'mine';
    if (b.buzzerId !== null) return 'other';
    if (!open) return 'closed';
    return b.lockedOutId === playerId ? 'locked' : 'ready';
  }

  playerState(playerId: number | undefined): PlayerState {
    const p = playerId !== undefined ? this.players.get(playerId) : undefined;
    if (!p) return { joined: false, players: this.sortedPlayers().map((x) => this.summary(x)) };
    const c = this.cur;
    const mine = c?.answers.get(p.id);
    // Le score affiché n'inclut la question en cours qu'une fois révélée (les réponses sont enregistrées à ce moment-là).
    return {
      joined: true,
      me: { id: p.id, name: p.name, score: this.scores.get(p.id) ?? 0 },
      phase: this.phase,
      paused: this.isPaused(),
      question: c && this.phase === 'question'
        ? {
            rqId: c.rqId,
            kind: c.kind,
            choiceCount: c.choices.length,
            open: c.open,
            mediaReady: c.mediaReady,
            launched: c.launched,
            answeredSlot: mine?.slot ?? null,
            timer: this.timerView(),
            buzz: c.blind ? { state: this.buzzState(c.blind, c.open, p.id), buzzerName: this.summaryOf(c.blind.buzzerId)?.name ?? null } : null,
          }
        : null,
      reveal: c && this.phase === 'reveal'
        ? {
            answered: !!mine,
            correct: mine?.correct ?? false,
            points: mine ? mine.basePoints + mine.bonusPoints : 0,
            crown: mine?.rank === 1,
          }
        : null,
      stats: this.phase === 'awards' ? this.playerStats.get(p.id) ?? null : null,
    };
  }
}

export const engine = new GameEngine();
