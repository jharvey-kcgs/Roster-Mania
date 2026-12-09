import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { REGIONS, type RegionId } from '@/data/regions';
import { ALL_TEAMS, getTeamsForRegion } from '@/data/teams';
import { newDraft, applyPick, isDraftDone, runAuto, type DraftState } from '@/engine/draft';
import { draftedStrength, generateMatch, winProbability, type MatchResult } from '@/engine/matchSim';
import { createSeason, isSeasonOver, resolveRound, simUserSeries, userPair } from '@/engine/season';
import { ROLES, type Role, type RunPlayer } from '@/types/run';
import { advancePlayoffs, createPlayoffs, placements, PLAYOFF_BEST_OF, recordResult, type PlayoffState, type MatchDef } from '@/engine/playoffs';
import { simSeries, standings, teamBaseStrength } from '@/engine/season';
import type { Season, Side } from '@/types/season';

// The run in progress (kept in memory; not saved if the app closes).
// Screens read it with useCurrentRun() and change it with the functions below.

export type GameState = {
  /** The side the player is on this game. */
  side: Side;
  draft: DraftState;
  match?: MatchResult;
  /** Win probability of the player's side, from the finished draft. */
  winChance?: number;
};

export type SeriesState = {
  opponent: number;
  userWins: number;
  oppWins: number;
  /** Winner of each finished game, in order. */
  history: ('user' | 'opp')[];
  firstSide: Side;
  /** Fearless draft: champions picked in earlier games of this series (both sides). */
  fearless: boolean;
  locked: string[];
  /** Fearless: the champions played in each finished game, by who played them. */
  lockedGames?: { game: number; you: string[]; them: string[] }[];
  bestOf: number;
  /** 'playoff' series belong to a bracket match instead of a regular-season round. */
  context: 'season' | 'playoff';
  game?: GameState;
};

export type CurrentRun = {
  region: RegionId;
  roster: RunPlayer[];
  synergy: number;
  season: Season;
  series?: SeriesState;
  /** Set once the regular season ends and the player made the playoffs. */
  playoffs?: PlayoffState;
  /** The player's next bracket match, if still alive. */
  playoffMatch?: { def: MatchDef; teams: [number, number] };
  /** True once this run's result has been written to run history. */
  recorded?: boolean;
};

let state: CurrentRun | null = null;
const listeners = new Set<() => void>();
const LEGACY_KEY = 'rosterMania.currentRun'; // single-run save from earlier versions
const slotKey = (region: RegionId) => `rosterMania.run.${region}`;
const STORAGE_VERSION = 1;

const set = (next: CurrentRun | null) => {
  state = next;
  listeners.forEach((l) => l());
  void persist(next);
};

/** A run that is over (missed the playoffs, or lost out of Worlds contention) is not kept. */
export function isRunEnded(run: CurrentRun): boolean {
  const region = REGIONS.find((r) => r.id === run.region);
  if (!region) return true;
  if (isSeasonOver(run.season)) {
    const idx = standings(run.season).findIndex((r) => r.team === 0);
    if (idx >= region.playoffTeams) return true;
  }
  const placement = playerPlacement(run);
  return placement !== undefined && placement > region.worldsSlots;
}

/** Saved automatically after every change, so closing the app loses nothing. */
async function persist(run: CurrentRun | null) {
  try {
    if (!run) return;
    if (isRunEnded(run)) await AsyncStorage.removeItem(slotKey(run.region));
    else await AsyncStorage.setItem(slotKey(run.region), JSON.stringify({ v: STORAGE_VERSION, run }));
  } catch {
    // Saving is best effort; the run keeps going in memory.
  }
}

function parseSaved(raw: string | null): CurrentRun | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { v?: number; run?: CurrentRun };
    const run = parsed.run;
    if (parsed.v !== STORAGE_VERSION || !run || !run.season || !Array.isArray(run.season.teams) || !run.roster) return null;
    return run;
  } catch {
    return null;
  }
}

/**
 * Every saved run, one slot per region (so an LCK run and an LEC run can be
 * in progress at the same time). Also moves a save from the old single slot.
 */
export async function listSavedRuns(): Promise<CurrentRun[]> {
  try {
    const legacy = parseSaved(await AsyncStorage.getItem(LEGACY_KEY));
    if (legacy) {
      await AsyncStorage.setItem(slotKey(legacy.region), JSON.stringify({ v: STORAGE_VERSION, run: legacy }));
    }
    if (legacy !== null || (await AsyncStorage.getItem(LEGACY_KEY)) !== null) await AsyncStorage.removeItem(LEGACY_KEY);
    const out: CurrentRun[] = [];
    for (const r of REGIONS) {
      const key = slotKey(r.id);
      const raw = await AsyncStorage.getItem(key);
      const run = parseSaved(raw);
      if (run) out.push(run);
      else if (raw) await AsyncStorage.removeItem(key);
    }
    return out;
  } catch {
    return [];
  }
}

/** Makes a saved run the one in play (no re-save needed; it is already stored). */
export function openRun(run: CurrentRun) {
  state = run;
  listeners.forEach((l) => l());
}

/** One line for the Continue button, e.g. "LCS · Series 3 of 7 · 2-0". */
export function describeRun(run: CurrentRun): string {
  const region = REGIONS.find((r) => r.id === run.region);
  const league = region?.league ?? run.region;
  const me = standings(run.season).find((r) => r.team === 0);
  const record = me ? `${me.seriesWins}-${me.seriesLosses}` : '';
  const placement = playerPlacement(run);
  if (placement !== undefined) return `${league} · Qualified for Worlds (${placement}${['st', 'nd', 'rd'][placement - 1] ?? 'th'}) · ${record}`;
  if (run.playoffs) return `${league} · Playoffs · ${record}`;
  if (isSeasonOver(run.season)) return `${league} · Regular season complete · ${record}`;
  return `${league} · Series ${run.season.round + 1} of ${run.season.rounds.length} · ${record}`;
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const getCurrentRun = () => state;
export function useCurrentRun(): CurrentRun | null {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

const rng = Math.random;
const foe = (s: Side): Side => (s === 'blue' ? 'red' : 'blue');

export function startRun(regionId: RegionId, roster: RunPlayer[]) {
  const region = REGIONS.find((r) => r.id === regionId);
  if (!region) return;
  const season = createSeason(region, roster, getTeamsForRegion(regionId), ALL_TEAMS, rng);
  set({
    region: regionId,
    roster,
    synergy: season.teams[0].synergy,
    season,
  });
}

export function clearRun() {
  const region = state?.region;
  set(null);
  if (region) void AsyncStorage.removeItem(slotKey(region)).catch(() => undefined);
}

/** Deletes every saved run (all regions) and the run in memory. */
export async function deleteAllSavedRuns() {
  set(null);
  try {
    await AsyncStorage.multiRemove([LEGACY_KEY, ...REGIONS.map((r) => slotKey(r.id))]);
  } catch {
    // Nothing more we can do; the next list will drop anything unreadable.
  }
}

/** Champions in lane order: Top, Jungle, Mid, ADC, Support. */
function byLane(picks: { role: Role; champion: string }[]): string[] {
  return ROLES.map((r) => picks.find((p) => p.role === r)?.champion).filter((c): c is string => !!c);
}

/** Side for game n (1-based): random first side, then alternate; game 3 is a coin flip. */
function sideFor(series: SeriesState, gameNumber: number): Side {
  if (gameNumber === series.bestOf) return rng() < 0.5 ? 'blue' : 'red';
  return gameNumber === 1 ? series.firstSide : foe(series.firstSide);
}

function beginGame(run: CurrentRun, series: SeriesState): SeriesState {
  const gameNumber = series.history.length + 1;
  const side = sideFor(series, gameNumber);
  const opp = run.season.teams[series.opponent];
  const players = { [side]: run.season.teams[0].players, [foe(side)]: opp.players } as Record<Side, typeof opp.players>;
  const draft = runAuto(newDraft(players, series.fearless ? series.locked : []), side, rng);
  return { ...series, game: { side, draft } };
}

export function startSeries(fearless = true) {
  if (!state || state.series || isSeasonOver(state.season)) return;
  const up = userPair(state.season);
  if (!up) return;
  const series: SeriesState = {
    opponent: up.opponent,
    userWins: 0,
    oppWins: 0,
    history: [],
    firstSide: rng() < 0.5 ? 'blue' : 'red',
    fearless,
    locked: [],
    lockedGames: [],
    bestOf: state.season.bestOf,
    context: 'season',
  };
  set({ ...state, series: beginGame(state, series) });
}

function finishDraft(run: CurrentRun, game: GameState, series: SeriesState): GameState {
  const { draft, side } = game;
  const champs = (s: Side) =>
    Object.fromEntries(draft.picks[s].map((p) => [p.role, p.champion])) as Record<Role, string>;
  const userStrength = draftedStrength(draft.players[side], champs(side), run.synergy);
  const oppStrength = draftedStrength(draft.players[foe(side)], champs(foe(side)), run.season.teams[series.opponent].synergy);
  const p = winProbability(userStrength, oppStrength);
  const blueDiff = side === 'blue' ? userStrength - oppStrength : oppStrength - userStrength;
  const match = generateMatch(
    {
      blue: { players: draft.players.blue, champions: champs('blue') },
      red: { players: draft.players.red, champions: champs('red') },
    },
    blueDiff,
    rng,
  );
  return { ...game, match, winChance: p };
}

/** The player locks in a champion for a role during their pick turn. */
export function pickChampion(role: Role, champion: string) {
  if (!state?.series?.game) return;
  const run = state;
  const series = run.series as SeriesState;
  const game = series.game as GameState;
  let draft = applyPick(game.draft, game.side, role, champion);
  draft = runAuto(draft, game.side, rng);
  let next: GameState = { ...game, draft };
  if (isDraftDone(draft)) next = finishDraft(run, next, series);
  set({ ...run, series: { ...series, game: next } });
}

/** After the recap: record the game, then either start the next game or finish the series. */
export function finishGame(): 'next-game' | 'series-over' {
  if (!state?.series?.game?.match) return 'series-over';
  const run = state;
  const series = run.series as SeriesState;
  const game = series.game as GameState;
  const userWon = (game.match as MatchResult).winner === game.side;
  const updated: SeriesState = {
    ...series,
    userWins: series.userWins + (userWon ? 1 : 0),
    oppWins: series.oppWins + (userWon ? 0 : 1),
    history: [...series.history, userWon ? 'user' : 'opp'],
    locked: [...series.locked, ...game.draft.picks.blue.map((p) => p.champion), ...game.draft.picks.red.map((p) => p.champion)],
    lockedGames: [
      ...(series.lockedGames ?? []),
      {
        game: series.history.length + 1,
        // Lane order (Top to Support), whatever order they were picked in.
        you: byLane(game.draft.picks[game.side]),
        them: byLane(game.draft.picks[game.side === 'blue' ? 'red' : 'blue']),
      },
    ],
    game: undefined,
  };
  const need = Math.ceil(series.bestOf / 2);
  if (updated.userWins >= need || updated.oppWins >= need) {
    if (series.context === 'playoff' && run.playoffs && run.playoffMatch) {
      const m = run.playoffMatch;
      const userIsA = m.teams[0] === 0;
      let po = recordResult(
        run.playoffs,
        m.def.id,
        m.teams,
        userIsA ? updated.userWins : updated.oppWins,
        userIsA ? updated.oppWins : updated.userWins,
      );
      const adv = advancePlayoffs(po, run.season, 0, rng);
      po = adv.state;
      set({ ...run, playoffs: po, playoffMatch: adv.userMatch, series: undefined });
      return 'series-over';
    }
    const season = resolveRound(run.season, updated.userWins, updated.oppWins, rng);
    set({ ...run, season, series: undefined });
    return 'series-over';
  }
  set({ ...run, series: beginGame(run, updated) });
  return 'next-game';
}

/** Resolve the player's next series on rating alone (no champion draft). */
export function simNextSeries() {
  if (!state || state.series || isSeasonOver(state.season)) return;
  const r = simUserSeries(state.season, rng);
  set({ ...state, season: resolveRound(state.season, r.userWins, r.oppWins, rng) });
}

/** Resolve every remaining series on rating alone. */
export function simRestOfSeason() {
  if (!state || state.series) return;
  let season = state.season;
  while (!isSeasonOver(season)) {
    const r = simUserSeries(season, rng);
    season = resolveRound(season, r.userWins, r.oppWins, rng);
  }
  set({ ...state, season });
}

/** Top finishers of the regular season enter a double-elimination bracket. */
export function startPlayoffs() {
  if (!state || state.playoffs || !isSeasonOver(state.season)) return;
  const region = REGIONS.find((r) => r.id === state!.region);
  if (!region) return;
  const table = standings(state.season);
  const seeds = table.slice(0, region.playoffTeams).map((r) => r.team);
  if (!seeds.includes(0)) return; // missed the playoffs
  const adv = advancePlayoffs(createPlayoffs(seeds), state.season, 0, rng);
  set({ ...state, playoffs: adv.state, playoffMatch: adv.userMatch });
}

/** Begin the player's next playoff series (best of 5, interactive). */
export function startPlayoffSeries(fearless = true) {
  if (!state || state.series || !state.playoffMatch) return;
  const m = state.playoffMatch;
  const opponent = m.teams[0] === 0 ? m.teams[1] : m.teams[0];
  const series: SeriesState = {
    opponent,
    userWins: 0,
    oppWins: 0,
    history: [],
    firstSide: rng() < 0.5 ? 'blue' : 'red',
    fearless,
    locked: [],
    lockedGames: [],
    bestOf: PLAYOFF_BEST_OF,
    context: 'playoff',
  };
  set({ ...state, series: beginGame(state, series) });
}

/** Resolve the player's next playoff series on rating alone. */
export function simPlayoffSeries() {
  if (!state || state.series || !state.playoffs || !state.playoffMatch) return;
  const m = state.playoffMatch;
  const r = simSeries(teamBaseStrength(state.season, m.teams[0]), teamBaseStrength(state.season, m.teams[1]), PLAYOFF_BEST_OF, rng);
  const adv = advancePlayoffs(recordResult(state.playoffs, m.def.id, m.teams, r.winsA, r.winsB), state.season, 0, rng);
  set({ ...state, playoffs: adv.state, playoffMatch: adv.userMatch });
}

/** Final playoff placement (1-based) of the player, once the bracket is done. */
export function playerPlacement(run: CurrentRun): number | undefined {
  if (!run.playoffs || run.playoffMatch) return undefined;
  const order = (() => {
    try {
      return placements(run.playoffs);
    } catch {
      return undefined;
    }
  })();
  const i = order?.indexOf(0);
  return i === undefined || i < 0 ? undefined : i + 1;
}

/** Marks the run's result as written to history (so reopening the hub never records it twice). */
export function markRecorded() {
  if (state && !state.recorded) set({ ...state, recorded: true });
}

/** A few lines for the Continue screen: where the saved run stands. */
export function runRecap(run: CurrentRun): string[] {
  const lines: string[] = [];
  const region = REGIONS.find((r) => r.id === run.region);
  const table = standings(run.season);
  const pos = table.findIndex((r) => r.team === 0) + 1;
  const ord = (n: number) => `${n}${['st', 'nd', 'rd'][n - 1] ?? 'th'}`;
  const placement = playerPlacement(run);
  if (placement !== undefined && region) {
    lines.push(`Playoffs done: ${ord(placement)}. Qualified for Worlds (${placement <= region.directToSwiss ? 'Swiss Stage' : 'Play-Ins'}).`);
  } else if (run.playoffs) {
    lines.push(`In the playoffs${run.playoffMatch ? `: next is the ${run.playoffMatch.def.label.toLowerCase()}` : ''}.`);
  } else if (isSeasonOver(run.season)) {
    lines.push(`Regular season over: finished ${ord(pos)} of ${run.season.teams.length}.`);
  } else {
    lines.push(`Standing ${ord(pos)} of ${run.season.teams.length}, ${run.season.rounds.length - run.season.round} series left.`);
  }
  if (run.series) {
    const opp = run.season.teams[run.series.opponent];
    const g = run.series.game;
    lines.push(
      `Series vs ${opp.name} in progress (${run.series.userWins}-${run.series.oppWins}${run.series.bestOf === 5 ? ', best of 5' : ''}). ` +
        (g?.match ? 'Game finished, recap waiting.' : g ? 'Champion draft in progress.' : ''),
    );
  } else if (!run.playoffs) {
    const last = run.season.results[run.season.round - 1]?.find((x) => x && (x.a === 0 || x.b === 0));
    if (last) {
      const mine = last.a === 0 ? last.winsA : last.winsB;
      const theirs = last.a === 0 ? last.winsB : last.winsA;
      lines.push(`Last series: ${mine > theirs ? 'won' : 'lost'} ${mine}-${theirs} vs ${run.season.teams[last.a === 0 ? last.b : last.a].name}.`);
    }
  }
  return lines;
}
