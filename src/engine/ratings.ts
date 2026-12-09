import type { RunPlayer } from '@/types/run';
import type { TeamEntry } from '@/types/team';

// Pure helpers for player ratings (60 to 99) and roster strength.
// Starting values: tune by simulation (see README, Tune difficulty).

export type Tier = 'S' | 'A' | 'B' | 'C' | 'D';

/** Coarse tier used for the optional draft hint (numbers stay hidden). */
export function ratingTier(rating: number): Tier {
  if (rating >= 94) return 'S';
  if (rating >= 87) return 'A';
  if (rating >= 79) return 'B';
  if (rating >= 71) return 'C';
  return 'D';
}

/** Average of the five player ratings, rounded. */
export function rosterOverall(players: readonly Pick<RunPlayer, 'rating'>[]): number {
  if (players.length === 0) return 0;
  return Math.round(players.reduce((sum, p) => sum + p.rating, 0) / players.length);
}

export const SYNERGY_PER_PAIR = 1;
export const SYNERGY_MAX = 3;

/**
 * Pairs of drafted players who were teammates on the same team-year at
 * some point. Each pair is listed once (by player ids, in roster order).
 */
export function synergyPairs(
  players: readonly Pick<RunPlayer, 'playerId' | 'handle'>[],
  allTeams: readonly TeamEntry[],
): [string, string][] {
  const ids = new Set(players.map((p) => p.playerId));
  const handleOf = new Map(players.map((p) => [p.playerId, p.handle]));
  const found = new Set<string>();
  const pairs: [string, string][] = [];
  for (const team of allTeams) {
    const here = Object.values(team.starters)
      .map((s) => s.playerId)
      .filter((id) => ids.has(id));
    for (let i = 0; i < here.length; i++) {
      for (let j = i + 1; j < here.length; j++) {
        const key = [here[i], here[j]].sort().join('|');
        if (found.has(key)) continue;
        found.add(key);
        pairs.push([handleOf.get(here[i]) as string, handleOf.get(here[j]) as string]);
      }
    }
  }
  return pairs;
}

/** Synergy bonus added to team strength: 1 per linked pair, capped at 3. */
export function synergyBonus(pairCount: number): number {
  return Math.min(SYNERGY_MAX, pairCount * SYNERGY_PER_PAIR);
}
