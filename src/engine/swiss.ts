import { gameOrder, simSeries } from '@/engine/season';
import { shuffle, type Rng } from '@/engine/rng';

// Swiss stage: 16 teams, 3 wins advances and 3 losses eliminates (8 advance).
// Series are Bo1, except matches where the winner would advance or the loser
// would be eliminated: those are Bo3. Teams on the same record play each other.

export const SWISS_WINS = 3;
export const SWISS_LOSSES = 3;

export type SwissMatch = {
  a: number;
  b: number;
  bestOf: number;
  winsA?: number;
  winsB?: number;
  games?: ('a' | 'b')[];
};

export type SwissState = {
  /** Team indices taking part. */
  teams: number[];
  /** Region of each team index (used to avoid same-region matches in round 1). */
  regionOf: Record<number, string>;
  wins: Record<number, number>;
  losses: Record<number, number>;
  /** Teams that reached 3 wins, in the order they did. */
  advanced: number[];
  eliminated: number[];
  /** Rounds so far; the last one is the current round. */
  rounds: SwissMatch[][];
};

export function createSwiss(teams: number[], regionOf: Record<number, string>, rng: Rng): SwissState {
  const s: SwissState = {
    teams,
    regionOf,
    wins: Object.fromEntries(teams.map((t) => [t, 0])),
    losses: Object.fromEntries(teams.map((t) => [t, 0])),
    advanced: [],
    eliminated: [],
    rounds: [],
  };
  s.rounds.push(pairRound(s, rng));
  return s;
}

const isActive = (s: SwissState, t: number) => s.wins[t] < SWISS_WINS && s.losses[t] < SWISS_LOSSES;
const isDecider = (s: SwissState, t: number) => s.wins[t] === SWISS_WINS - 1 || s.losses[t] === SWISS_LOSSES - 1;

function hasPlayed(s: SwissState, a: number, b: number): boolean {
  return s.rounds.some((r) => r.some((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a)));
}

function pairGroup(s: SwissState, group: number[], avoidRegion: boolean, rng: Rng): [number, number][] {
  let best: [number, number][] | undefined;
  let bestBad = Infinity;
  for (let attempt = 0; attempt < 60; attempt++) {
    const pool = shuffle(group, rng);
    const pairs: [number, number][] = [];
    let bad = 0;
    while (pool.length > 1) {
      const a = pool.shift() as number;
      let idx = pool.findIndex((b) => !hasPlayed(s, a, b) && !(avoidRegion && s.regionOf[a] === s.regionOf[b]));
      if (idx < 0) idx = pool.findIndex((b) => !hasPlayed(s, a, b));
      if (idx < 0) {
        idx = 0;
        bad += 3;
      } else if (avoidRegion && s.regionOf[a] === s.regionOf[pool[idx]]) bad += 1;
      pairs.push([a, pool.splice(idx, 1)[0]]);
    }
    if (bad < bestBad) {
      best = pairs;
      bestBad = bad;
      if (bad === 0) break;
    }
  }
  return best ?? [];
}

function pairRound(s: SwissState, rng: Rng): SwissMatch[] {
  const groups = new Map<string, number[]>();
  for (const t of s.teams) {
    if (!isActive(s, t)) continue;
    const key = `${s.wins[t]}-${s.losses[t]}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const out: SwissMatch[] = [];
  const first = s.rounds.length === 0;
  for (const group of groups.values()) {
    for (const [a, b] of pairGroup(s, group, first, rng)) {
      out.push({ a, b, bestOf: isDecider(s, a) || isDecider(s, b) ? 3 : 1 });
    }
  }
  return out;
}

export const currentRound = (s: SwissState): SwissMatch[] => s.rounds[s.rounds.length - 1];
export const isSwissDone = (s: SwissState) => s.teams.every((t) => !isActive(s, t));

/** Applies a result to the current round. Returns a new state (shallow-copied). */
export function recordSwiss(
  s: SwissState,
  a: number,
  b: number,
  winsA: number,
  winsB: number,
  games?: ('a' | 'b')[],
): SwissState {
  const round = currentRound(s);
  const i = round.findIndex((m) => m.winsA === undefined && ((m.a === a && m.b === b) || (m.a === b && m.b === a)));
  if (i < 0) return s;
  const m = round[i];
  const flip = m.a !== a;
  const wa = flip ? winsB : winsA;
  const wb = flip ? winsA : winsB;
  const g = games && flip ? games.map((x) => (x === 'a' ? 'b' : 'a') as 'a' | 'b') : games;
  const nextRound = round.map((x, j) => (j === i ? { ...x, winsA: wa, winsB: wb, ...(g ? { games: g } : {}) } : x));
  const winner = wa > wb ? m.a : m.b;
  const loser = wa > wb ? m.b : m.a;
  const next: SwissState = {
    ...s,
    rounds: [...s.rounds.slice(0, -1), nextRound],
    wins: { ...s.wins, [winner]: s.wins[winner] + 1 },
    losses: { ...s.losses, [loser]: s.losses[loser] + 1 },
    advanced: s.advanced,
    eliminated: s.eliminated,
  };
  if (next.wins[winner] === SWISS_WINS) next.advanced = [...s.advanced, winner];
  if (next.losses[loser] === SWISS_LOSSES) next.eliminated = [...s.eliminated, loser];
  return next;
}

/**
 * Simulates every match until the next one involving `userIndex` (returned),
 * or until the stage is finished. `strength(i)` gives a team's rating strength.
 */
export function advanceSwiss(
  state: SwissState,
  userIndex: number,
  strength: (team: number) => number,
  rng: Rng,
): { state: SwissState; userMatch?: SwissMatch } {
  let s = state;
  for (let guard = 0; guard < 20; guard++) {
    for (const m of currentRound(s)) {
      if (m.winsA !== undefined) continue;
      if (m.a === userIndex || m.b === userIndex) continue;
      const r = simSeries(strength(m.a), strength(m.b), m.bestOf, rng);
      s = recordSwiss(s, m.a, m.b, r.winsA, r.winsB, gameOrder(r.winsA, r.winsB, rng));
    }
    const pending = currentRound(s).find((m) => m.winsA === undefined);
    if (pending) return { state: s, userMatch: pending };
    if (isSwissDone(s)) return { state: s };
    s = { ...s, rounds: [...s.rounds, pairRound(s, rng)] };
  }
  return { state: s };
}

/** Teams that advanced, best first: fewest losses, then earliest. */
export function swissSeeds(s: SwissState): number[] {
  return s.advanced
    .map((t, i) => ({ t, i }))
    .sort((x, y) => s.losses[x.t] - s.losses[y.t] || x.i - y.i)
    .map((x) => x.t);
}

/** Starts the next round (call when every match of the current one has a result). */
export function startNextRound(s: SwissState, rng: Rng): SwissState {
  return { ...s, rounds: [...s.rounds, pairRound(s, rng)] };
}
