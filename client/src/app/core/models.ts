// Copie de server/src/game/types.ts (formes des états envoyés par le serveur) + objets de l'API admin.

export type Phase = 'lobby' | 'question' | 'reveal' | 'roundResults' | 'final' | 'awards';
export type MediaType = 'image' | 'video' | 'audio';
export type MediaStatus = 'idle' | 'playing' | 'paused' | 'ended';
/** qcm : 2 ou 4 choix ; blindtest : extrait audio + buzzer, le présentateur attribue les points. */
export type QuestionKind = 'qcm' | 'blindtest';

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

export interface BlindView {
  /** Joueur qui a la main (a buzzé en premier) : les autres buzzers sont bloqués, la musique est en pause. */
  buzzer: PlayerSummary | null;
  /** Joueur qui vient d'avoir la main : bloqué jusqu'à ce qu'un autre joueur buzze. */
  lockedOutId: number | null;
  /** Qui a trouvé le titre / l'artiste (null = pas encore trouvé). */
  titleBy: PlayerSummary | null;
  artistBy: PlayerSummary | null;
  /** Une réponse « artiste » est attendue. */
  hasArtist: boolean;
  /** Points : titre = points de base, artiste = +50 %. */
  titlePoints: number;
  artistPoints: number;
  /** Réponse attendue : envoyée à la télé seulement après « passer à la suite », toujours au présentateur. */
  songTitle: string | null;
  songArtist: string | null;
}

export interface QuestionView {
  rqId: number;
  kind: QuestionKind;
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
  /** Blindtest uniquement. */
  blind: BlindView | null;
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

/**
 * Buzzer du téléphone : ready = on peut buzzer ; mine = j'ai la main ; other = un autre a la main ;
 * locked = je viens d'avoir la main, j'attends qu'un autre buzze ; closed = extrait pas encore lancé / buzzers fermés.
 */
export type BuzzState = 'ready' | 'mine' | 'other' | 'locked' | 'closed';

export interface PlayerQuestionView {
  rqId: number;
  kind: QuestionKind;
  choiceCount: number;
  open: boolean;
  mediaReady: boolean;
  launched: boolean;
  answeredSlot: number | null;
  timer: TimerView | null;
  /** Blindtest uniquement. */
  buzz: { state: BuzzState; buzzerName: string | null } | null;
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
  kind: QuestionKind;
  choices: string[];
  correctIndex: number;
  songTitle: string | null;
  songArtist: string | null;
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
