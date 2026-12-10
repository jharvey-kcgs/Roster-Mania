import type { MatchResult, PlayerLine } from '@/engine/matchSim';
import { buildAiSeries } from '@/engine/spectate';
import type { Role } from '@/types/run';
import type { SeasonTeam, Side } from '@/types/season';

// Series Recap data. A finished game is kept as a small summary (no event list), so a whole
// series is a few kilobytes and can be saved with the run.

export type GameSummary = {
  /** The side team A (the player, or the first-listed team) played. */
  aSide: Side;
  winner: Side;
  durationSec: number;
  lines: PlayerLine[];
  totals: MatchResult['totals'];
};

export type SeriesRecap = {
  /** Where it was played, e.g. "Upper final". */
  label: string;
  nameA: string;
  nameB: string;
  scoreA: number;
  scoreB: number;
  games: GameSummary[];
  /** Games the series could have gone to (a best-of-1 has no Series Recap, only the game recap). */
  bestOf?: number;
};

export function summarize(match: MatchResult, aSide: Side): GameSummary {
  return { aSide, winner: match.winner, durationSec: match.durationSec, lines: match.lines, totals: match.totals };
}

/** How much a player's game mattered: kills and assists against deaths. */
export const impact = (l: PlayerLine) => (l.kills + 0.7 * l.assists) / (l.deaths + 1);

/** Player of the Game: the best line on the winning side. */
export function playerOfGame(g: Pick<GameSummary, 'winner' | 'lines'>): PlayerLine {
  return g.lines.filter((l) => l.side === g.winner).sort((a, b) => impact(b) - impact(a))[0];
}

export type SeriesStar = {
  team: 'a' | 'b';
  handle: string;
  role: Role;
  /** The games this player's team won: game number (1-based), the player's line and whether they were Player of the Game. */
  games: { game: number; line: PlayerLine; potg: boolean }[];
  score: number;
};

/** Player of the Series: from the series-winning team, judged only on the games that team won. */
export function playerOfSeries(r: SeriesRecap): SeriesStar | undefined {
  if (r.scoreA === r.scoreB) return undefined;
  const team: 'a' | 'b' = r.scoreA > r.scoreB ? 'a' : 'b';
  const byRole = new Map<Role, SeriesStar>();
  r.games.forEach((g, i) => {
    const side = team === 'a' ? g.aSide : g.aSide === 'blue' ? 'red' : 'blue';
    if (g.winner !== side) return;
    const potg = playerOfGame(g);
    for (const l of g.lines.filter((x) => x.side === side)) {
      const star = byRole.get(l.role) ?? { team, handle: l.handle, role: l.role, games: [], score: 0 };
      star.games.push({ game: i + 1, line: l, potg: potg.role === l.role });
      star.score += impact(l) + (potg.role === l.role ? 1 : 0);
      byRole.set(l.role, star);
    }
  });
  return [...byRole.values()].sort((a, b) => b.score - a.score)[0];
}

/** Rebuilds an AI-vs-AI (or simulated) series: the same seed always gives the same games. */
export function buildAiRecap(a: SeasonTeam, b: SeasonTeam, order: ('a' | 'b')[], seedKey: string, label: string): SeriesRecap {
  const games = buildAiSeries(a, b, order, seedKey).map((g) => summarize(g.match, g.aSide));
  const scoreA = order.filter((x) => x === 'a').length;
  return { label, nameA: a.name, nameB: b.name, scoreA, scoreB: order.length - scoreA, games };
}
