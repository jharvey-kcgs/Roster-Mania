import statsJson from '../../data-src/champion-stats.json';
import type { Role } from '@/types/run';

// Champion list and per-player champion history, built from Oracle's Elixir by
// scripts/data-build/build-champions.py. Bundled; no network.
type StatsFile = {
  champions: string[];
  roles: Record<string, Role>;
  plays: Record<string, number>;
  players: Record<string, Record<string, [number, number]>>;
};
const stats = statsJson as unknown as StatsFile;

export const CHAMPIONS: readonly string[] = stats.champions;

/** The role this champion is most often played in. */
export function championRole(champion: string): Role | undefined {
  return stats.roles[champion];
}

/** How often the champion appears in pro play, 0 to 1 (most played = 1). */
const MAX_PLAYS = Math.max(...Object.values(stats.plays));
export function championPopularity(champion: string): number {
  return (stats.plays[champion] ?? 0) / MAX_PLAYS;
}

/** Games a player played on a champion in their team's year. */
export function gamesOn(year: number, playerId: string, champion: string): number {
  return stats.players[`${year}|${playerId}`]?.[champion]?.[0] ?? 0;
}

/** The player's most played champions that year, best first. */
export function signatureChampions(year: number, playerId: string, count = 3): string[] {
  const rec = stats.players[`${year}|${playerId}`];
  if (!rec) return [];
  return Object.entries(rec)
    .sort((a, b) => b[1][0] - a[1][0])
    .slice(0, count)
    .map(([c]) => c);
}
