import { prisma } from '../db';
import type { Award, PlayerStats, RankingRow, RoundStat } from './types';

/** Classement « compétition » : les ex-aequo partagent la même place (1, 1, 3…). */
export function rank(entries: { playerId: number; name: string; points: number }[]): RankingRow[] {
  const sorted = [...entries].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  let previous = 0;
  return sorted.map((e, i) => {
    const r = i > 0 && sorted[i - 1].points === e.points ? previous : i + 1;
    previous = r;
    return { ...e, rank: r };
  });
}

/** Points de tous les joueurs de la partie : réponses + bonus / malus du présentateur. */
export async function computeTotals(gameId: number): Promise<Map<number, number>> {
  const players = await prisma.player.findMany({
    where: { gameId },
    include: { answers: true, adjustments: true },
  });
  const totals = new Map<number, number>();
  for (const p of players) {
    const fromAnswers = p.answers.reduce((s, a) => s + a.basePoints + a.bonusPoints, 0);
    const fromAdjustments = p.adjustments.reduce((s, a) => s + a.amount, 0);
    totals.set(p.id, fromAnswers + fromAdjustments);
  }
  return totals;
}

/** Classement d'une seule manche (réponses + bonus / malus donnés pendant cette manche). */
export async function computeRoundRanking(roundId: number): Promise<RankingRow[]> {
  const round = await prisma.round.findUniqueOrThrow({
    where: { id: roundId },
    include: {
      game: { include: { players: true } },
      questions: { include: { answers: true } },
      adjustments: true,
    },
  });
  const points = new Map<number, number>(round.game.players.map((p) => [p.id, 0]));
  for (const rq of round.questions) {
    for (const a of rq.answers) points.set(a.playerId, (points.get(a.playerId) ?? 0) + a.basePoints + a.bonusPoints);
  }
  for (const adj of round.adjustments) points.set(adj.playerId, (points.get(adj.playerId) ?? 0) + adj.amount);
  return rank(round.game.players.map((p) => ({ playerId: p.id, name: p.name, points: points.get(p.id) ?? 0 })));
}

export async function computeFinalRanking(gameId: number): Promise<RankingRow[]> {
  const players = await prisma.player.findMany({ where: { gameId } });
  const totals = await computeTotals(gameId);
  return rank(players.map((p) => ({ playerId: p.id, name: p.name, points: totals.get(p.id) ?? 0 })));
}

export async function computeStats(gameId: number): Promise<{ perPlayer: Map<number, PlayerStats>; awards: Award[] }> {
  const ranking = await computeFinalRanking(gameId);
  const rounds = await prisma.round.findMany({
    where: { gameId },
    include: { theme: true, questions: { where: { playedAt: { not: null } }, include: { answers: true } } },
    orderBy: { number: 'asc' },
  });
  // Questions jouées, dans l'ordre chronologique.
  const played = rounds
    .flatMap((r) => r.questions.map((q) => ({ ...q, round: r })))
    .sort((a, b) => a.playedAt!.getTime() - b.playedAt!.getTime());

  const perPlayer = new Map<number, PlayerStats>();
  for (const row of ranking) {
    let streak = 0;
    let longestStreak = 0;
    let correctCount = 0;
    let firstCount = 0;
    let speedBonus = 0;
    const times: number[] = [];
    const roundPoints = new Map<number, RoundStat>();
    for (const r of rounds) roundPoints.set(r.id, { number: r.number, themeName: r.theme.name, points: 0 });

    for (const q of played) {
      const a = q.answers.find((x) => x.playerId === row.playerId);
      if (a?.correct) {
        streak++;
        correctCount++;
        if (a.rank === 1) firstCount++;
        speedBonus += a.bonusPoints;
      } else {
        streak = 0;
      }
      longestStreak = Math.max(longestStreak, streak);
      if (a) {
        times.push(a.responseMs);
        roundPoints.get(q.round.id)!.points += a.basePoints + a.bonusPoints;
      }
    }

    const byPoints = [...roundPoints.values()].sort((a, b) => b.points - a.points);
    perPlayer.set(row.playerId, {
      rank: row.rank,
      playersCount: ranking.length,
      total: row.points,
      longestStreak,
      correctCount,
      playedCount: played.length,
      correctPct: played.length ? Math.round((correctCount / played.length) * 100) : 0,
      firstCount,
      speedBonus,
      avgResponseMs: times.length ? Math.round(times.reduce((s, t) => s + t, 0) / times.length) : null,
      fastestMs: times.length ? Math.min(...times) : null,
      bestRound: byPoints[0] ?? null,
      worstRound: byPoints.length >= 2 ? byPoints[byPoints.length - 1] : null,
    });
  }

  const awards: Award[] = [];
  const names = (id: number) => ranking.find((r) => r.playerId === id)!.name;
  const best = (pick: (s: PlayerStats) => number | null) => {
    let max = -Infinity;
    let ids: number[] = [];
    for (const [id, s] of perPlayer) {
      const v = pick(s);
      if (v === null || v <= 0) continue;
      if (v > max) {
        max = v;
        ids = [id];
      } else if (v === max) ids.push(id);
    }
    return { max, names: ids.map(names) };
  };

  const champions = ranking.filter((r) => r.rank === 1);
  if (champions.length) {
    awards.push({
      emoji: '🏆', title: 'Champion', description: '1er du classement final',
      names: champions.map((c) => c.name), value: `${champions[0].points} points`,
    });
  }
  const eclair = best((s) => s.firstCount);
  if (eclair.names.length) {
    awards.push({
      emoji: '⚡', title: "L'éclair", description: 'Le plus souvent premier à répondre juste',
      names: eclair.names, value: `${eclair.max} fois premier`,
    });
  }
  const feu = best((s) => s.longestStreak);
  if (feu.names.length) {
    awards.push({
      emoji: '🔥', title: 'En feu', description: 'La plus longue série de bonnes réponses',
      names: feu.names, value: `${feu.max} bonnes réponses d'affilée`,
    });
  }
  const sniper = best((s) => s.correctPct);
  if (sniper.names.length) {
    awards.push({
      emoji: '🎯', title: 'Le sniper', description: 'Le meilleur pourcentage de bonnes réponses',
      names: sniper.names, value: `${sniper.max} % de bonnes réponses`,
    });
  }
  const philo = best((s) => s.avgResponseMs);
  if (philo.names.length) {
    awards.push({
      emoji: '🐢', title: 'Le philosophe', description: 'Le temps de réponse moyen le plus long',
      names: philo.names, value: `${(philo.max / 1000).toFixed(1)} s en moyenne`,
    });
  }

  return { perPlayer, awards };
}
