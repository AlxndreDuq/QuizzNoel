// Copie de server/src/game/types.ts (formes des états envoyés par le serveur) + objets de l'API admin.

export type Phase = 'lobby' | 'question' | 'reveal' | 'roundResults' | 'final' | 'awards';
export type MediaType = 'image' | 'video' | 'audio';
export type MediaStatus = 'idle' | 'playing' | 'paused' | 'ended';

export interface PlayerSummary {
  id: number;
  name: string;
  connected: boolean;
}

export interface TimerView {
  durationMs: number;
  remainingMs: number;
  running: boolean;
}

export interface QuestionView {
  rqId: number;
  index: number;
  total: number;
  themeName: string;
  text: string;
  /** Textes des réponses dans l'ordre d'affichage (slot 0 = ★, 1 = ♥, 2 = ●, 3 = ▲). */
  choices: string[];
  mediaType: MediaType | null;
  mediaUrl: string | null;
  mediaReady: boolean;
  /** Chrono ou extrait lancé au moins une fois. */
  launched: boolean;
  /** Réponses ouvertes. */
  open: boolean;
  timer: TimerView | null;
  media: { status: MediaStatus; restartSeq: number } | null;
  /** Image / vidéo mise en avant sur la télé (énoncé et réponses masqués). */
  mediaFocus: boolean;
  /** Bonne réponse : envoyée à la télé seulement après « passer à la suite », toujours au présentateur. */
  correctSlot: number | null;
}

export interface PauseView {
  paused: boolean;
  manual: boolean;
  missing: PlayerSummary[];
}

export interface RankingRow {
  playerId: number;
  name: string;
  points: number;
  rank: number;
}

export interface RoundResults {
  number: number;
  themeName: string;
  rows: RankingRow[];
}

export interface Award {
  emoji: string;
  title: string;
  description: string;
  names: string[];
  value: string;
}

export interface RoundStat {
  number: number;
  themeName: string;
  points: number;
}

export interface PlayerStats {
  rank: number;
  playersCount: number;
  total: number;
  longestStreak: number;
  correctCount: number;
  playedCount: number;
  correctPct: number;
  firstCount: number;
  speedBonus: number;
  avgResponseMs: number | null;
  fastestMs: number | null;
  bestRound: RoundStat | null;
  worstRound: RoundStat | null;
}

export interface TvState {
  phase: Phase;
  players: PlayerSummary[];
  question: QuestionView | null;
  pause: PauseView;
  roundResults: RoundResults | null;
  finalRanking: RankingRow[] | null;
  awards: Award[] | null;
}

export interface PresenterPlayer extends PlayerSummary {
  /** Total sur toutes les manches. */
  score: number;
  /** Points sur la manche en cours (ou la dernière jouée, cf. PresenterState.scoreRound). */
  roundScore: number;
  answered: boolean;
}

export interface PresenterState extends Omit<TvState, 'players'> {
  players: PresenterPlayer[];
  themes: { id: number; name: string; available: number }[];
  round: { number: number; themeName: string } | null;
  /** Numéro de la manche dont roundScore donne les points (null avant la première manche). */
  scoreRound: number | null;
}

export interface PlayerQuestionView {
  rqId: number;
  choiceCount: number;
  open: boolean;
  mediaReady: boolean;
  launched: boolean;
  answeredSlot: number | null;
  timer: TimerView | null;
}

export interface PlayerReveal {
  answered: boolean;
  correct: boolean;
  points: number;
  crown: boolean;
}

export type PlayerState =
  | { joined: false; players: PlayerSummary[] }
  | {
      joined: true;
      me: { id: number; name: string; score: number };
      phase: Phase;
      paused: boolean;
      question: PlayerQuestionView | null;
      reveal: PlayerReveal | null;
      stats: PlayerStats | null;
    };

// ── API admin ──

export interface Theme {
  id: number;
  name: string;
  questionCount: number;
}

export interface Question {
  id: number;
  themeId: number;
  text: string;
  choices: string[];
  correctIndex: number;
  timeLimit: number;
  mediaType: MediaType | null;
  mediaUrl: string | null;
  played: boolean;
}

export interface Settings {
  basePoints: number;
  bonus1: number;
  bonus2: number;
  bonus3: number;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  playerId?: number;
  token?: string;
}
