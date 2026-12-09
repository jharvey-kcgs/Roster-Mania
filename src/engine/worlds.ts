import { REGIONS, WORLDS, type RegionId } from '@/data/regions';
import { advancePlayoffs, createPlayoffs, isPlayoffsDone, placements, recordResult, type PlayoffState } from '@/engine/playoffs';
import type { Rng } from '@/engine/rng';
import { shuffle } from '@/engine/rng';
import { buildSquad, teamBaseStrength } from '@/engine/season';
import { advanceSwiss, createSwiss, recordSwiss, swissSeeds, type SwissState } from '@/engine/swiss';
import type { RunStage } from '@/types/run';
import type { SeasonTeam } from '@/types/season';
import type { TeamEntry } from '@/types/team';

// The Worlds tournament: Play-Ins (4 teams, Bo3 double elimination, 1 advances),
// Swiss (16 teams, 3 wins / 3 losses), then an 8-team Bo5 double-elimination knockout.
// Every non-user series is decided up front on ratings; the player can WATCH them.

export const PLAYIN_BEST_OF = 3;
export const KNOCKOUT_BEST_OF = 5;

export type WorldsStage = 'play-ins' | 'swiss' | 'knockout' | 'done';

export type WorldsMatchRef = {
  stage: 'play-ins' | 'swiss' | 'knockout';
  /** Playoff def id, or "swiss" for a Swiss match. */
  id: string;
  label: string;
  teams: [number, number];
  bestOf: number;
};

export type WorldsState = {
  /** Index 0 is the player. */
  teams: SeasonTeam[];
  regions: RegionId[];
  stage: WorldsStage;
  playIns: PlayoffState;
  /** Teams that start in the Swiss stage (the Play-In winner joins them). */
  direct: number[];
  swiss?: SwissState;
  knockout?: PlayoffState;
  /** The match waiting for the player, if any. */
  userMatch?: WorldsMatchRef;
  /** Where the player went out (set the moment it happens, except the knockout). */
  /** Games of each other-team series the player has watched or skipped, by `matchKey`. */
  viewed?: Record<string, number>;
  userOut?: RunStage;
  finish?: RunStage;
  champion?: number;
};

/** How many squads each region adds around the player. */
export function worldsSlotsFor(region: RegionId, placement: number) {
  const direct = placement <= (REGIONS.find((r) => r.id === region)?.directToSwiss ?? 0);
  return { direct };
}

export function createWorlds(
  user: SeasonTeam,
  userRegion: RegionId,
  userPlacement: number,
  allTeams: readonly TeamEntry[],
  rng: Rng,
): WorldsState {
  const userDirect = worldsSlotsFor(userRegion, userPlacement).direct;
  const used = new Set<string>([user.name]);
  const teams: SeasonTeam[] = [user];
  const regions: RegionId[] = [userRegion];
  const playIn: number[] = [];
  const direct: number[] = [];
  const addSquads = (region: RegionId, count: number, into: number[]) => {
    const pool = allTeams.filter((t) => t.region === region);
    for (let i = 0; i < count; i++) {
      teams.push(buildSquad(pool, allTeams, used, rng));
      regions.push(region);
      into.push(teams.length - 1);
    }
  };
  (userDirect ? direct : playIn).push(0);
  for (const r of REGIONS) {
    const dCount = r.directToSwiss - (r.id === userRegion && userDirect ? 1 : 0);
    const pCount = r.toPlayIns - (r.id === userRegion && !userDirect ? 1 : 0);
    addSquads(r.id, dCount, direct);
    addSquads(r.id, pCount, playIn);
  }
  const w: WorldsState = {
    teams,
    regions,
    stage: 'play-ins',
    playIns: createPlayoffs(shuffle(playIn, rng), PLAYIN_BEST_OF),
    direct,
  };
  return advanceWorlds(w, rng);
}

const strength = (w: WorldsState) => (i: number) => teamBaseStrength(w, i);

/** Plays everything that doesn't involve the player, up to the player's next series. */
export function advanceWorlds(input: WorldsState, rng: Rng): WorldsState {
  let w: WorldsState = { ...input, userMatch: undefined };
  for (let guard = 0; guard < 8; guard++) {
    if (w.stage === 'play-ins') {
      const r = advancePlayoffs(w.playIns, w, 0, rng);
      w = { ...w, playIns: r.state };
      if (r.userMatch) {
        return { ...w, userMatch: { stage: 'play-ins', id: r.userMatch.def.id, label: r.userMatch.def.label, teams: r.userMatch.teams, bestOf: PLAYIN_BEST_OF } };
      }
      if (!isPlayoffsDone(w.playIns)) return w;
      const winner = placements(w.playIns)[0];
      if (w.playIns.seeds.includes(0) && winner !== 0) w = { ...w, userOut: 'play-ins' };
      const regionOf = Object.fromEntries(w.regions.map((r, i) => [i, r]));
      const entrants = [...w.direct, winner];
      w = { ...w, stage: 'swiss', swiss: createSwiss(entrants, regionOf, rng) };
    } else if (w.stage === 'swiss') {
      const sw = w.swiss as SwissState;
      const r = advanceSwiss(sw, 0, strength(w), rng);
      w = { ...w, swiss: r.state };
      if (!w.userOut && r.state.eliminated.includes(0)) w = { ...w, userOut: 'swiss' };
      if (r.userMatch) {
        return { ...w, userMatch: { stage: 'swiss', id: 'swiss', label: swissLabel(r.state, r.userMatch.a), teams: [r.userMatch.a, r.userMatch.b], bestOf: r.userMatch.bestOf } };
      }
      if (r.state.advanced.length < WORLDS.knockoutTeams) return w;
      w = { ...w, stage: 'knockout', knockout: createPlayoffs(swissSeeds(r.state), KNOCKOUT_BEST_OF) };
    } else if (w.stage === 'knockout') {
      const r = advancePlayoffs(w.knockout as PlayoffState, w, 0, rng);
      w = { ...w, knockout: r.state };
      if (r.userMatch) {
        return { ...w, userMatch: { stage: 'knockout', id: r.userMatch.def.id, label: r.userMatch.def.label, teams: r.userMatch.teams, bestOf: KNOCKOUT_BEST_OF } };
      }
      if (!isPlayoffsDone(r.state)) return w;
      const order = placements(r.state);
      const pos = order.indexOf(0);
      const fromKnockout: RunStage | undefined =
        pos < 0 ? undefined : pos === 0 ? 'champion' : pos === 1 ? 'finals' : pos <= 3 ? 'semifinals' : 'quarterfinals';
      return { ...w, stage: 'done', champion: order[0], finish: w.userOut ?? fromKnockout ?? 'swiss' };
    } else return w;
  }
  return w;
}

function swissLabel(s: SwissState, a: number): string {
  const rec = `${s.wins[a]}-${s.losses[a]}`;
  const round = s.rounds.length;
  return `Swiss round ${round} (${rec})`;
}

/** Applies the result of the player's series, then plays on to the next one. */
export function recordUserWorldsMatch(
  w: WorldsState,
  winsUser: number,
  winsOpp: number,
  games: ('a' | 'b')[] | undefined,
  rng: Rng,
): WorldsState {
  const m = w.userMatch;
  if (!m) return w;
  const [a, b] = m.teams;
  const userIsA = a === 0;
  const winsA = userIsA ? winsUser : winsOpp;
  const winsB = userIsA ? winsOpp : winsUser;
  let next: WorldsState = { ...w };
  if (m.stage === 'swiss') next.swiss = recordSwiss(w.swiss as SwissState, a, b, winsA, winsB, games);
  else if (m.stage === 'play-ins') next.playIns = recordResult(w.playIns, m.id, m.teams, winsA, winsB, games);
  else next.knockout = recordResult(w.knockout as PlayoffState, m.id, m.teams, winsA, winsB, games);
  return advanceWorlds(next, rng);
}

/** Simulates all that is left (used when the player is out and wants the result). */
export function simRestOfWorlds(w: WorldsState, rng: Rng): WorldsState {
  let s = w;
  for (let i = 0; i < 60 && s.stage !== 'done'; i++) {
    const m = s.userMatch;
    if (!m) {
      s = advanceWorlds(s, rng);
      if (!s.userMatch && s.stage !== 'done') break;
      continue;
    }
    const sa = teamBaseStrength(s, 0);
    const sb = teamBaseStrength(s, m.teams[0] === 0 ? m.teams[1] : m.teams[0]);
    // Rating-only series for the player's side.
    const need = Math.floor(m.bestOf / 2) + 1;
    let u = 0;
    let o = 0;
    const p = 1 / (1 + Math.exp(-(sa - sb) / 8));
    const order: ('a' | 'b')[] = [];
    while (u < need && o < need) {
      const win = rng() < p;
      win ? u++ : o++;
      const userIsA = m.teams[0] === 0;
      order.push(win === userIsA ? 'a' : 'b');
    }
    s = recordUserWorldsMatch(s, u, o, order, rng);
  }
  return s;
}

export type WorldsMatchRow = {
  stage: 'play-ins' | 'swiss' | 'knockout';
  id: string;
  label: string;
  a: number;
  b: number;
  winsA: number;
  winsB: number;
  games?: ('a' | 'b')[];
};

/** All finished matches of a stage, newest last, for the hub's list and WATCH buttons. */
export function finishedMatches(w: WorldsState, stage: 'play-ins' | 'swiss' | 'knockout'): WorldsMatchRow[] {
  if (stage === 'swiss') {
    const sw = w.swiss;
    if (!sw) return [];
    return sw.rounds.flatMap((round, ri) =>
      round
        .filter((m) => m.winsA !== undefined)
        .map((m) => ({ stage, id: `swiss-${ri}`, label: `Swiss round ${ri + 1}`, a: m.a, b: m.b, winsA: m.winsA as number, winsB: m.winsB as number, games: m.games })),
    );
  }
  const st = stage === 'play-ins' ? w.playIns : w.knockout;
  if (!st) return [];
  return st.defs
    .filter((d) => st.results[d.id])
    .map((d) => {
      const r = st.results[d.id];
      return { stage, id: d.id, label: d.label, a: r.a, b: r.b, winsA: r.winsA, winsB: r.winsB, games: r.games };
    });
}

export const matchKey = (row: Pick<WorldsMatchRow, 'stage' | 'id' | 'a' | 'b'>) => `${row.stage}|${row.id}|${row.a}|${row.b}`;

/** Every finished match in the order the tournament played them. */
export function allMatchesInOrder(w: WorldsState): WorldsMatchRow[] {
  return [...finishedMatches(w, 'play-ins'), ...finishedMatches(w, 'swiss'), ...finishedMatches(w, 'knockout')];
}

export const totalGames = (row: WorldsMatchRow) => row.winsA + row.winsB;
export const gamesViewed = (w: WorldsState, row: WorldsMatchRow) => w.viewed?.[matchKey(row)] ?? 0;

/** The player's own series count as seen; others are seen once every game was watched or skipped. */
export function isSeen(w: WorldsState, row: WorldsMatchRow): boolean {
  return row.a === 0 || row.b === 0 || gamesViewed(w, row) >= totalGames(row);
}

/** Matches played so far that the player has not caught up on yet, oldest first. */
export const unseenMatches = (w: WorldsState): WorldsMatchRow[] => allMatchesInOrder(w).filter((r) => !isSeen(w, r));
