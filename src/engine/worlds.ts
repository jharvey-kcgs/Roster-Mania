import { REGIONS, WORLDS, type RegionId } from '@/data/regions';
import { createPlayoffs, nextMatch, placements, recordResult, type PlayoffState } from '@/engine/playoffs';
import type { Rng } from '@/engine/rng';
import { shuffle } from '@/engine/rng';
import { buildSquad, gameOrder, simSeries, teamBaseStrength } from '@/engine/season';
import { createSwiss, currentRound, isSwissDone, recordSwiss, startNextRound, swissSeeds, type SwissState } from '@/engine/swiss';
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
  /** True when team 0 (the player) is in this match. */
  user: boolean;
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
  /** The next match of the tournament, whoever plays it. Nothing is played ahead of it. */
  next?: WorldsMatchRef;
  /** An other-teams series being watched or skipped game by game (decided when first touched). */
  live?: { order: ('a' | 'b')[]; played: number };
  /** The series that finished most recently, for a one-line recap. */
  last?: { a: number; b: number; winsA: number; winsB: number };
  /** Where the player went out (set the moment it happens, except the knockout). */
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

function pendingSwiss(sw: SwissState) {
  return currentRound(sw).find((m) => m.winsA === undefined);
}

/**
 * Finds the next match of the tournament (the player's or anyone's) and moves to
 * the next stage when one finishes. Nothing is simulated here.
 */
export function advanceWorlds(input: WorldsState, rng: Rng): WorldsState {
  let w: WorldsState = { ...input, next: undefined };
  for (let guard = 0; guard < 12; guard++) {
    if (w.stage === 'play-ins') {
      const m = nextMatch(w.playIns);
      if (m) return { ...w, next: { stage: 'play-ins', id: m.def.id, label: m.def.label, teams: m.teams, bestOf: PLAYIN_BEST_OF, user: m.teams.includes(0) } };
      const winner = placements(w.playIns)[0];
      if (w.playIns.seeds.includes(0) && winner !== 0) w = { ...w, userOut: 'play-ins' };
      const regionOf = Object.fromEntries(w.regions.map((r, i) => [i, r]));
      w = { ...w, stage: 'swiss', swiss: createSwiss([...w.direct, winner], regionOf, rng) };
    } else if (w.stage === 'swiss') {
      let sw = w.swiss as SwissState;
      let p = pendingSwiss(sw);
      if (!p && !isSwissDone(sw)) {
        sw = startNextRound(sw, rng);
        w = { ...w, swiss: sw };
        p = pendingSwiss(sw);
      }
      if (p) {
        return { ...w, next: { stage: 'swiss', id: 'swiss', label: swissLabel(sw, p.a), teams: [p.a, p.b], bestOf: p.bestOf, user: p.a === 0 || p.b === 0 } };
      }
      w = { ...w, stage: 'knockout', knockout: createPlayoffs(swissSeeds(sw), KNOCKOUT_BEST_OF) };
    } else if (w.stage === 'knockout') {
      const ko = w.knockout as PlayoffState;
      const m = nextMatch(ko);
      if (m) return { ...w, next: { stage: 'knockout', id: m.def.id, label: m.def.label, teams: m.teams, bestOf: KNOCKOUT_BEST_OF, user: m.teams.includes(0) } };
      const order = placements(ko);
      const pos = order.indexOf(0);
      const fromKnockout: RunStage | undefined =
        pos < 0 ? undefined : pos === 0 ? 'champion' : pos === 1 ? 'finals' : pos <= 3 ? 'semifinals' : 'quarterfinals';
      return { ...w, stage: 'done', champion: order[0], finish: w.userOut ?? fromKnockout ?? 'swiss' };
    } else return w;
  }
  return w;
}

function swissLabel(s: SwissState, a: number): string {
  return `Swiss round ${s.rounds.length} (${s.wins[a]}-${s.losses[a]})`;
}

/** Records the result of `next` (teams in a/b order) and moves on to the following match. */
export function recordWorldsSeries(w: WorldsState, winsA: number, winsB: number, games: ('a' | 'b')[] | undefined, rng: Rng): WorldsState {
  const m = w.next;
  if (!m) return w;
  const [a, b] = m.teams;
  let next: WorldsState = { ...w, live: undefined, last: { a, b, winsA, winsB } };
  if (m.stage === 'swiss') {
    const sw = recordSwiss(w.swiss as SwissState, a, b, winsA, winsB, games);
    next = { ...next, swiss: sw };
    if (!next.userOut && sw.eliminated.includes(0)) next.userOut = 'swiss';
  } else if (m.stage === 'play-ins') next.playIns = recordResult(w.playIns, m.id, m.teams, winsA, winsB, games);
  else next.knockout = recordResult(w.knockout as PlayoffState, m.id, m.teams, winsA, winsB, games);
  return advanceWorlds(next, rng);
}

/** The player's series is decided: `winsUser` and `winsOpp` in their own order. */
export function recordUserWorldsMatch(
  w: WorldsState,
  winsUser: number,
  winsOpp: number,
  games: ('a' | 'b')[] | undefined,
  rng: Rng,
): WorldsState {
  const m = w.next;
  if (!m) return w;
  const userIsA = m.teams[0] === 0;
  return recordWorldsSeries(w, userIsA ? winsUser : winsOpp, userIsA ? winsOpp : winsUser, games, rng);
}

/** Decides the series of an other-teams match (once) so it can be watched game by game. */
export function ensureLive(w: WorldsState, rng: Rng): WorldsState {
  if (!w.next || w.next.user || w.live) return w;
  const [a, b] = w.next.teams;
  const r = simSeries(teamBaseStrength(w, a), teamBaseStrength(w, b), w.next.bestOf, rng);
  return { ...w, live: { order: gameOrder(r.winsA, r.winsB, rng), played: 0 } };
}

/** `played` games of the live series have been watched or skipped; records it when it is over. */
export function setLivePlayed(w: WorldsState, played: number, rng: Rng): WorldsState {
  if (!w.live) return w;
  const live = { ...w.live, played: Math.max(w.live.played, played) };
  if (live.played < live.order.length) return { ...w, live };
  const winsA = live.order.filter((x) => x === 'a').length;
  return recordWorldsSeries({ ...w, live }, winsA, live.order.length - winsA, live.order, rng);
}

/** The live series as a row the spectator can build games from. */
export function liveRow(w: WorldsState): WorldsMatchRow | undefined {
  if (!w.next || !w.live) return undefined;
  const { order } = w.live;
  const winsA = order.filter((x) => x === 'a').length;
  return { stage: w.next.stage, id: w.next.id, label: w.next.label, a: w.next.teams[0], b: w.next.teams[1], winsA, winsB: order.length - winsA, games: order };
}

/** Plays every other-team match of the current stage, stopping at the player's own series or the stage's end. */
export function skipStage(input: WorldsState, rng: Rng): WorldsState {
  let w = input;
  const stage = w.stage;
  for (let guard = 0; guard < 60; guard++) {
    if (w.stage !== stage || !w.next || w.next.user) return w;
    w = ensureLive(w, rng);
    w = setLivePlayed(w, (w.live as NonNullable<WorldsState['live']>).order.length, rng);
  }
  return w;
}

/** Simulates all that is left on ratings (tests and tools). */
export function simRestOfWorlds(input: WorldsState, rng: Rng): WorldsState {
  let w = input;
  for (let guard = 0; guard < 120 && w.next; guard++) {
    const [a, b] = w.next.teams;
    const r = simSeries(teamBaseStrength(w, a), teamBaseStrength(w, b), w.next.bestOf, rng);
    w = recordWorldsSeries(w, r.winsA, r.winsB, gameOrder(r.winsA, r.winsB, rng), rng);
  }
  return w;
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

