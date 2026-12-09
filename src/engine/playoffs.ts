import { gameOrder, simSeries, teamBaseStrength } from '@/engine/season';
import type { Rng } from '@/engine/rng';
import type { SeasonTeam } from '@/types/season';

// Double-elimination playoffs, every series best of 5.
// 8 teams: the classic bracket. 6 teams: seeds 1 and 2 start in the upper semifinals.
// Lower-bracket drop-ins cross over so teams avoid an immediate rematch.
// Grand final: if the lower-bracket team wins it, a second grand final is played.

export const PLAYOFF_BEST_OF = 5;

export type Source =
  | { seed: number } // 1-based seed
  | { winner: string }
  | { loser: string };

export type MatchDef = {
  id: string;
  /** Shown on the bracket, e.g. "Upper semifinal". */
  label: string;
  bracket: 'upper' | 'lower' | 'final';
  a: Source;
  b: Source;
};

export type MatchResultRecord = { a: number; b: number; winsA: number; winsB: number; games?: ('a' | 'b')[] };

export type PlayoffState = {
  size: 4 | 6 | 8;
  /** Games per series (defaults to 5). */
  bestOf?: number;
  defs: MatchDef[];
  /** seeds[0] is the 1 seed: a team index into season.teams. */
  seeds: number[];
  results: Record<string, MatchResultRecord>;
};

const w = (id: string): Source => ({ winner: id });
const l = (id: string): Source => ({ loser: id });
const s = (seed: number): Source => ({ seed });

function defs8(): MatchDef[] {
  return [
    { id: 'U1A', label: 'Upper round 1', bracket: 'upper', a: s(1), b: s(8) },
    { id: 'U1B', label: 'Upper round 1', bracket: 'upper', a: s(4), b: s(5) },
    { id: 'U1C', label: 'Upper round 1', bracket: 'upper', a: s(2), b: s(7) },
    { id: 'U1D', label: 'Upper round 1', bracket: 'upper', a: s(3), b: s(6) },
    { id: 'U2E', label: 'Upper semifinal', bracket: 'upper', a: w('U1A'), b: w('U1B') },
    { id: 'U2F', label: 'Upper semifinal', bracket: 'upper', a: w('U1C'), b: w('U1D') },
    { id: 'L1H', label: 'Lower round 1', bracket: 'lower', a: l('U1A'), b: l('U1B') },
    { id: 'L1I', label: 'Lower round 1', bracket: 'lower', a: l('U1C'), b: l('U1D') },
    { id: 'L2J', label: 'Lower round 2', bracket: 'lower', a: l('U2F'), b: w('L1H') },
    { id: 'L2K', label: 'Lower round 2', bracket: 'lower', a: l('U2E'), b: w('L1I') },
    { id: 'UF', label: 'Upper final', bracket: 'upper', a: w('U2E'), b: w('U2F') },
    { id: 'L3', label: 'Lower semifinal', bracket: 'lower', a: w('L2J'), b: w('L2K') },
    { id: 'LF', label: 'Lower final', bracket: 'lower', a: l('UF'), b: w('L3') },
    { id: 'GF', label: 'Grand final', bracket: 'final', a: w('UF'), b: w('LF') },
    { id: 'GF2', label: 'Grand final (reset)', bracket: 'final', a: w('UF'), b: w('LF') },
  ];
}

function defs4(): MatchDef[] {
  return [
    { id: 'U1A', label: 'Upper round 1', bracket: 'upper', a: s(1), b: s(4) },
    { id: 'U1B', label: 'Upper round 1', bracket: 'upper', a: s(2), b: s(3) },
    { id: 'UF', label: 'Upper final', bracket: 'upper', a: w('U1A'), b: w('U1B') },
    { id: 'L1H', label: 'Lower round 1', bracket: 'lower', a: l('U1A'), b: l('U1B') },
    { id: 'LF', label: 'Lower final', bracket: 'lower', a: l('UF'), b: w('L1H') },
    { id: 'GF', label: 'Grand final', bracket: 'final', a: w('UF'), b: w('LF') },
    { id: 'GF2', label: 'Grand final (reset)', bracket: 'final', a: w('UF'), b: w('LF') },
  ];
}

function defs6(): MatchDef[] {
  return [
    { id: 'U1A', label: 'Upper round 1', bracket: 'upper', a: s(4), b: s(5) },
    { id: 'U1B', label: 'Upper round 1', bracket: 'upper', a: s(3), b: s(6) },
    { id: 'U2E', label: 'Upper semifinal', bracket: 'upper', a: s(1), b: w('U1A') },
    { id: 'U2F', label: 'Upper semifinal', bracket: 'upper', a: s(2), b: w('U1B') },
    { id: 'L1H', label: 'Lower round 1', bracket: 'lower', a: l('U1A'), b: l('U1B') },
    { id: 'L2J', label: 'Lower round 2', bracket: 'lower', a: l('U2E'), b: w('L1H') },
    { id: 'UF', label: 'Upper final', bracket: 'upper', a: w('U2E'), b: w('U2F') },
    { id: 'L3K', label: 'Lower round 3', bracket: 'lower', a: l('U2F'), b: w('L2J') },
    { id: 'LF', label: 'Lower final', bracket: 'lower', a: l('UF'), b: w('L3K') },
    { id: 'GF', label: 'Grand final', bracket: 'final', a: w('UF'), b: w('LF') },
    { id: 'GF2', label: 'Grand final (reset)', bracket: 'final', a: w('UF'), b: w('LF') },
  ];
}

/** `seeds`: team indices, best first. Length 4, 6 or 8. */
export function createPlayoffs(seeds: number[], bestOf = PLAYOFF_BEST_OF): PlayoffState {
  const size = seeds.length === 4 ? 4 : seeds.length === 6 ? 6 : 8;
  return { size, bestOf, defs: size === 4 ? defs4() : size === 6 ? defs6() : defs8(), seeds: seeds.slice(0, size), results: {} };
}

const winnerOf = (r: MatchResultRecord) => (r.winsA > r.winsB ? r.a : r.b);
const loserOf = (r: MatchResultRecord) => (r.winsA > r.winsB ? r.b : r.a);

function resolve(state: PlayoffState, src: Source): number | undefined {
  if ('seed' in src) return state.seeds[src.seed - 1];
  const id = 'winner' in src ? src.winner : src.loser;
  const r = state.results[id];
  if (!r) return undefined;
  return 'winner' in src ? winnerOf(r) : loserOf(r);
}

/** The reset game is only played if the lower-bracket team wins the first grand final. */
function isSkipped(state: PlayoffState, def: MatchDef): boolean {
  if (def.id !== 'GF2') return false;
  const gf = state.results.GF;
  return !!gf && winnerOf(gf) === gf.a;
}

export function participants(state: PlayoffState, def: MatchDef): [number, number] | undefined {
  const a = resolve(state, def.a);
  const b = resolve(state, def.b);
  return a === undefined || b === undefined ? undefined : [a, b];
}

/** First match, in bracket order, that has both teams and no result yet. */
export function nextMatch(state: PlayoffState): { def: MatchDef; teams: [number, number] } | undefined {
  for (const def of state.defs) {
    if (state.results[def.id] || isSkipped(state, def)) continue;
    // The reset game waits for the first grand final.
    if (def.id === 'GF2' && !state.results.GF) continue;
    const teams = participants(state, def);
    if (teams) return { def, teams };
  }
  return undefined;
}

export function isPlayoffsDone(state: PlayoffState): boolean {
  return !nextMatch(state) && !!state.results.GF && (!!state.results.GF2 || isSkipped(state, state.defs.find((d) => d.id === 'GF2') as MatchDef));
}

export function recordResult(
  state: PlayoffState,
  id: string,
  teams: [number, number],
  winsA: number,
  winsB: number,
  games?: ('a' | 'b')[],
): PlayoffState {
  return { ...state, results: { ...state.results, [id]: { a: teams[0], b: teams[1], winsA, winsB, ...(games ? { games } : {}) } } };
}

/**
 * Simulates every match on rating until the next one that involves `userIndex`
 * (returned so the player can play it), or until the bracket is finished.
 * Pass a `userIndex` of -1 to simulate everything. `season` only needs its teams.
 */
export function advancePlayoffs(
  state: PlayoffState,
  season: { teams: SeasonTeam[] },
  userIndex: number,
  rng: Rng,
): { state: PlayoffState; userMatch?: { def: MatchDef; teams: [number, number] } } {
  let s = state;
  for (let guard = 0; guard < 40; guard++) {
    const m = nextMatch(s);
    if (!m) return { state: s };
    if (m.teams.includes(userIndex)) return { state: s, userMatch: m };
    const r = simSeries(teamBaseStrength(season, m.teams[0]), teamBaseStrength(season, m.teams[1]), s.bestOf ?? PLAYOFF_BEST_OF, rng);
    s = recordResult(s, m.def.id, m.teams, r.winsA, r.winsB, gameOrder(r.winsA, r.winsB, rng));
  }
  return { state: s };
}

/** Final order of all playoff teams (team indices), 1st place first. Only valid when done. */
export function placements(state: PlayoffState): number[] {
  const r = state.results;
  const seedOf = (t: number) => state.seeds.indexOf(t);
  const byseed = (a: number, b: number) => seedOf(a) - seedOf(b);
  const final = r.GF2 ?? r.GF;
  const order: number[] = [winnerOf(final), loserOf(final), loserOf(r.LF)];
  if (state.size === 4) {
    order.push(loserOf(r.L1H));
  } else if (state.size === 8) {
    order.push(loserOf(r.L3));
    order.push(...[loserOf(r.L2J), loserOf(r.L2K)].sort(byseed));
    order.push(...[loserOf(r.L1H), loserOf(r.L1I)].sort(byseed));
  } else {
    order.push(loserOf(r.L3K), loserOf(r.L2J), loserOf(r.L1H));
  }
  return order;
}

export { winnerOf, loserOf };
