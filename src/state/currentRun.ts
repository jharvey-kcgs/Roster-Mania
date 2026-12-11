import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { REGIONS, type RegionId } from '@/data/regions';
import { ALL_TEAMS, getTeamsForRegion } from '@/data/teams';
import { newDraft, applyPick, isDraftDone, runAuto, type DraftState } from '@/engine/draft';
import { baseStrength, draftedStrength, generateMatch, winProbability, type MatchResult } from '@/engine/matchSim';
import { createSeason, gameOrder, isSeasonOver, resolveRound, simUserSeries, userPair } from '@/engine/season';
import { buildAiRecap, summarize, type GameSummary, type SeriesRecap } from '@/engine/recap';
import { buildAiSeries } from '@/engine/spectate';
import { ROLES, STAGE_LABELS, type Role, type RunPlayer } from '@/types/run';
import { advanceWorlds, createWorlds, ensureLive, liveRow, recordUserWorldsMatch, setLivePlayed, skipStage, type WorldsMatchRow, type WorldsState } from '@/engine/worlds';
import { advancePlayoffs, createPlayoffs, placements, PLAYOFF_BEST_OF, recordResult, type PlayoffState, type MatchDef } from '@/engine/playoffs';
import { simSeries, standings, teamBaseStrength } from '@/engine/season';
import type { Season, SeasonTeam, Side } from '@/types/season';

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
  /** Index into run.season.teams, or into run.worlds.teams for a Worlds series. */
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
  /** One summary per finished game (A = the player), for the Series Recap. */
  summaries?: GameSummary[];
  /** 'playoff' series belong to a bracket match, 'worlds' to the Worlds tournament. */
  context: 'season' | 'playoff' | 'worlds';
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
  /** The Worlds tournament, once the player has qualified and entered it. */
  worlds?: WorldsState;
  /** Roster-draft rerolls used (of 3) when the roster was built. */
  rerollsUsed?: number;
  /** True once this run's result has been written to run history. */
  recorded?: boolean;
  /** The recap of the series the player just finished. */
  lastRecap?: SeriesRecap;
  /** Recaps of the player's own playoff and Worlds series, kept so the bracket can reopen them. */
  recaps?: Record<string, SeriesRecap>;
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
  if (run.worlds?.finish && run.recorded) return true;
  const region = REGIONS.find((r) => r.id === run.region);
  if (!region) return true;
  if (isSeasonOver(run.season)) {
    const idx = standings(run.season).findIndex((r) => r.team === 0);
    if (idx >= region.playoffTeams) return true;
  }
  const placement = playerPlacement(run);
  return placement !== undefined && placement > region.worldsSlots;
}

/** The hub screen a series returns to when it ends. */
export const hubFor = (context: SeriesState['context']) => (context === 'worlds' ? '/play/worlds' : '/play/season') as '/play/worlds' | '/play/season';

/** The team the player is facing in a series. */
export function oppTeam(run: CurrentRun, series: SeriesState): SeasonTeam {
  return series.context === 'worlds' && run.worlds ? run.worlds.teams[series.opponent] : run.season.teams[series.opponent];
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
    // Worlds saved before it stepped match by match: work out the next match.
    if (run.worlds && run.worlds.stage !== 'done' && !run.worlds.next) run.worlds = advanceWorlds(run.worlds, Math.random);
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
  if (run.worlds) return `${league} · Worlds · ${run.worlds.finish ? STAGE_LABELS[run.worlds.finish] : run.worlds.stage === 'play-ins' ? 'Play-Ins' : run.worlds.stage === 'swiss' ? 'Swiss Stage' : 'Knockout'}`;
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

export function startRun(regionId: RegionId, roster: RunPlayer[], rerollsUsed = 0) {
  const region = REGIONS.find((r) => r.id === regionId);
  if (!region) return;
  const season = createSeason(region, roster, getTeamsForRegion(regionId), ALL_TEAMS, rng);
  set({
    region: regionId,
    roster,
    synergy: season.teams[0].synergy,
    season,
    rerollsUsed,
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
    await AsyncStorage.multiRemove([LEGACY_KEY, ...REGIONS.map((r) => slotKey(r.id)), ...REGIONS.map((r) => `rosterMania.draft.${r.id}`)]);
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
  const opp = oppTeam(run, series);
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
  const oppStrength = draftedStrength(draft.players[foe(side)], champs(foe(side)), oppTeam(run, series).synergy);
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

/** Plays out the rest of a series on rating alone (the player's current game counts as undecided). */
function simRemaining(run: CurrentRun, series: SeriesState): SeriesState {
  const p = winProbability(baseStrength(run.season.teams[0], run.synergy), baseStrength(oppTeam(run, series), oppTeam(run, series).synergy));
  const need = Math.ceil(series.bestOf / 2);
  let { userWins, oppWins } = series;
  const history = [...series.history];
  while (userWins < need && oppWins < need) {
    const win = rng() < p;
    if (win) userWins++;
    else oppWins++;
    history.push(win ? 'user' : 'opp');
  }
  // The simulated games get full recaps too: the player's side is auto-drafted like the opponent's.
  const played = series.summaries ?? [];
  let summaries = played;
  if (history.length > played.length) {
    const order = history.map((h) => (h === 'user' ? 'a' : 'b')) as ('a' | 'b')[];
    const made = buildAiSeries(run.season.teams[0], oppTeam(run, series), order, `sim|${series.context}|${series.opponent}|${Math.floor(rng() * 1e9)}`).map((g) => summarize(g.match, g.aSide));
    summaries = [...played, ...made.slice(played.length)];
  }
  return { ...series, userWins, oppWins, history, summaries, game: undefined };
}

const recapKey = (run: CurrentRun, context: SeriesState['context']): string | undefined => {
  if (context === 'playoff' && run.playoffMatch) return `playoffs:${run.playoffMatch.def.id}`;
  if (context === 'worlds' && run.worlds?.next) {
    const [a, b] = run.worlds.next.teams;
    return `${run.worlds.next.stage}:${run.worlds.next.id}:${Math.min(a, b)}-${Math.max(a, b)}`;
  }
  return undefined;
};

function makeRecap(run: CurrentRun, done: SeriesState): SeriesRecap {
  const label =
    done.context === 'playoff' ? run.playoffMatch?.def.label ?? 'Playoffs' : done.context === 'worlds' ? run.worlds?.next?.label ?? 'Worlds' : 'Regular season';
  return {
    label,
    nameA: run.season.teams[0].name,
    nameB: oppTeam(run, done).name,
    scoreA: done.userWins,
    scoreB: done.oppWins,
    games: done.summaries ?? [],
    bestOf: done.bestOf,
  };
}

/** Writes a decided series back to the season, bracket or Worlds. */
function concludeSeries(input: CurrentRun, done: SeriesState): SeriesRecap {
  const recap = makeRecap(input, done);
  const key = recapKey(input, done.context);
  const run: CurrentRun = { ...input, lastRecap: recap, recaps: key ? { ...(input.recaps ?? {}), [key]: recap } : input.recaps };
  concludeInner(run, done);
  return recap;
}

function concludeInner(run: CurrentRun, done: SeriesState) {
  if (done.context === 'worlds' && run.worlds) {
    const userIsA = run.worlds.next?.teams[0] === 0;
    const games = done.history.map((h) => ((h === 'user') === userIsA ? 'a' : 'b') as 'a' | 'b');
    const worlds = recordUserWorldsMatch(run.worlds, done.userWins, done.oppWins, games, rng);
    set({ ...run, worlds, series: undefined });
    return;
  }
  if (done.context === 'playoff' && run.playoffs && run.playoffMatch) {
    const m = run.playoffMatch;
    const userIsA = m.teams[0] === 0;
    const games = done.history.map((h) => ((h === 'user') === userIsA ? 'a' : 'b') as 'a' | 'b');
    let po = recordResult(
      run.playoffs,
      m.def.id,
      m.teams,
      userIsA ? done.userWins : done.oppWins,
      userIsA ? done.oppWins : done.userWins,
      games,
    );
    const adv = advancePlayoffs(po, run.season, 0, rng);
    po = adv.state;
    set({ ...run, playoffs: po, playoffMatch: adv.userMatch, series: undefined });
    return;
  }
  const season = resolveRound(run.season, done.userWins, done.oppWins, rng);
  set({ ...run, season, series: undefined });
}

/**
 * After the recap: record the game, then either start the next game or finish
 * the series. With `simRest`, the remaining games are simulated on rating.
 */
export function finishGame(simRest = false): 'next-game' | 'series-over' {
  if (!state?.series?.game?.match) return 'series-over';
  const run = state;
  const series = run.series as SeriesState;
  const game = series.game as GameState;
  const userWon = (game.match as MatchResult).winner === game.side;
  let updated: SeriesState = {
    ...series,
    userWins: series.userWins + (userWon ? 1 : 0),
    oppWins: series.oppWins + (userWon ? 0 : 1),
    history: [...series.history, userWon ? 'user' : 'opp'],
    summaries: [...(series.summaries ?? []), summarize(game.match as MatchResult, game.side)],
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
  const decided = () => updated.userWins >= need || updated.oppWins >= need;
  if (!decided() && simRest) updated = simRemaining(run, updated);
  if (decided()) {
    concludeSeries(run, updated);
    return 'series-over';
  }
  set({ ...run, series: beginGame(run, updated) });
  return 'next-game';
}

/** From the draft screen: skip the champion draft and sim this game and the rest of the series. */
export function simRestOfSeries(): SeriesRecap | undefined {
  if (!state?.series) return undefined;
  const run = state;
  const series = run.series as SeriesState;
  return concludeSeries(run, simRemaining(run, { ...series, game: undefined }));
}

/** Resolve the player's next series on rating alone (no champion draft). Returns its Series Recap. */
export function simNextSeries(): SeriesRecap | undefined {
  if (!state || state.series || isSeasonOver(state.season)) return undefined;
  const up = userPair(state.season);
  const r = simUserSeries(state.season, rng);
  const order = gameOrder(r.userWins, r.oppWins, rng);
  const recap = up
    ? { ...buildAiRecap(state.season.teams[0], state.season.teams[up.opponent], order, `sim|season|${up.opponent}|${Math.floor(rng() * 1e9)}`, 'Regular season'), bestOf: state.season.bestOf }
    : undefined;
  set({ ...state, season: resolveRound(state.season, r.userWins, r.oppWins, rng), lastRecap: recap });
  return recap;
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

/** Resolve the player's next playoff series on rating alone. Returns its Series Recap. */
export function simPlayoffSeries(): SeriesRecap | undefined {
  if (!state || state.series || !state.playoffs || !state.playoffMatch) return undefined;
  const m = state.playoffMatch;
  const r = simSeries(teamBaseStrength(state.season, m.teams[0]), teamBaseStrength(state.season, m.teams[1]), PLAYOFF_BEST_OF, rng);
  const games = gameOrder(r.winsA, r.winsB, rng);
  const userIsA = m.teams[0] === 0;
  const rel = games.map((g) => (userIsA ? g : g === 'a' ? 'b' : 'a')) as ('a' | 'b')[];
  const opp = state.season.teams[userIsA ? m.teams[1] : m.teams[0]];
  const recap = { ...buildAiRecap(state.season.teams[0], opp, rel, `sim|playoffs|${m.def.id}|${Math.floor(rng() * 1e9)}`, m.def.label), bestOf: PLAYOFF_BEST_OF };
  const adv = advancePlayoffs(recordResult(state.playoffs, m.def.id, m.teams, r.winsA, r.winsB, games), state.season, 0, rng);
  set({ ...state, playoffs: adv.state, playoffMatch: adv.userMatch, lastRecap: recap, recaps: { ...(state.recaps ?? {}), [`playoffs:${m.def.id}`]: recap } });
  return recap;
}

/** Enter Worlds once the playoffs are done and the player qualified. */
export function startWorlds() {
  if (!state || state.worlds) return;
  const placement = playerPlacement(state);
  const region = REGIONS.find((r) => r.id === state!.region);
  if (placement === undefined || !region || placement > region.worldsSlots) return;
  const worlds = createWorlds(state.season.teams[0], state.region, placement, ALL_TEAMS, rng);
  set({ ...state, worlds });
}

/** Begin the player's next Worlds series (interactive, with a champion draft per game). */
export function startWorldsSeries(fearless = true) {
  if (!state?.worlds?.next?.user || state.series) return;
  const m = state.worlds.next;
  const series: SeriesState = {
    opponent: m.teams[0] === 0 ? m.teams[1] : m.teams[0],
    userWins: 0,
    oppWins: 0,
    history: [],
    firstSide: rng() < 0.5 ? 'blue' : 'red',
    fearless,
    locked: [],
    lockedGames: [],
    bestOf: m.bestOf,
    context: 'worlds',
  };
  set({ ...state, series: beginGame(state, series) });
}

/** Resolve the player's next Worlds series on rating alone. */
export function simWorldsSeries(): SeriesRecap | undefined {
  if (!state?.worlds?.next?.user || state.series) return undefined;
  const run = state;
  const m = (run.worlds as WorldsState).next as NonNullable<WorldsState['next']>;
  const series: SeriesState = {
    opponent: m.teams[0] === 0 ? m.teams[1] : m.teams[0],
    userWins: 0,
    oppWins: 0,
    history: [],
    firstSide: 'blue',
    fearless: false,
    locked: [],
    bestOf: m.bestOf,
    context: 'worlds',
  };
  return concludeSeries(run, simRemaining(run, series));
}

/**
 * Gets the next other-teams match ready to watch: decides its series (once) and
 * returns the row and the index of the next game to show.
 */
export function prepareWorldsWatch(): { worlds: WorldsState; row: WorldsMatchRow; gameIndex: number } | undefined {
  if (!state?.worlds?.next || state.worlds.next.user || state.series) return undefined;
  const worlds = ensureLive(state.worlds, rng);
  if (worlds !== state.worlds) set({ ...state, worlds });
  const row = liveRow(worlds);
  return row && worlds.live ? { worlds, row, gameIndex: worlds.live.played } : undefined;
}

/** Skips the next game of the current other-teams series (the series is recorded after its last game). */
export function worldsSkipGame() {
  if (!state?.worlds?.next || state.worlds.next.user) return;
  const w = ensureLive(state.worlds, rng);
  set({ ...state, worlds: setLivePlayed(w, (w.live?.played ?? 0) + 1, rng) });
}

/** Sims the rest of the current other-teams series and returns the row, so its Series Recap can be shown. */
export function worldsSimSeries(): WorldsMatchRow | undefined {
  if (!state?.worlds?.next || state.worlds.next.user || state.series) return undefined;
  const w = ensureLive(state.worlds, rng);
  const row = liveRow(w);
  if (!row?.games) return undefined;
  set({ ...state, worlds: setLivePlayed(w, row.games.length, rng) });
  return row;
}

const rowGames = (row: WorldsMatchRow): ('a' | 'b')[] =>
  row.games && row.games.length === row.winsA + row.winsB ? row.games : [...Array<'a'>(row.winsA).fill('a'), ...Array<'b'>(row.winsB).fill('b')];

/**
 * The Series Recap of a finished Worlds series. The player's own series come from what was saved; every other
 * series is rebuilt from the same seed that the WATCH view uses, so it shows the games you watched.
 */
export function worldsSeriesRecap(run: CurrentRun, row: WorldsMatchRow): SeriesRecap | undefined {
  const w = run.worlds;
  if (!w) return undefined;
  const mine = run.recaps?.[`${row.stage}:${row.id}:${Math.min(row.a, row.b)}-${Math.max(row.a, row.b)}`];
  if (mine && (row.a === 0 || row.b === 0)) return mine;
  const bo = row.winsA + row.winsB;
  if (bo < 2 && row.stage === 'swiss') return undefined;
  const recap = buildAiRecap(w.teams[row.a], w.teams[row.b], rowGames(row), `${row.stage}|${row.id}|${row.a}|${row.b}`, row.label);
  return { ...recap, bestOf: row.stage === 'swiss' ? (bo > 1 ? 3 : 1) : bo };
}

/** The Series Recap of a finished regional playoff series, from saved results. */
export function playoffSeriesRecap(run: CurrentRun, defId: string, label: string, a: number, b: number): SeriesRecap | undefined {
  const mine = run.recaps?.[`playoffs:${defId}`];
  if (mine) return mine;
  const rec = run.playoffs?.results[defId];
  if (!rec) return undefined;
  const order: ('a' | 'b')[] = rec.games && rec.games.length === rec.winsA + rec.winsB ? rec.games : [...Array<'a'>(rec.winsA).fill('a'), ...Array<'b'>(rec.winsB).fill('b')];
  return { ...buildAiRecap(run.season.teams[a], run.season.teams[b], order, `playoffs|${defId}|${a}|${b}`, label), bestOf: PLAYOFF_BEST_OF };
}

/** A watched game (1-based number) is over. */
export function worldsGameWatched(gameNumber: number) {
  if (!state?.worlds?.live) return;
  set({ ...state, worlds: setLivePlayed(state.worlds, gameNumber, rng) });
}

/** Plays out the rest of the current stage, up to your own series or the end of the stage. */
export function worldsSkipStage() {
  if (!state?.worlds || state.series) return;
  set({ ...state, worlds: skipStage(state.worlds, rng) });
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
  if (run.worlds) {
    const w = run.worlds;
    lines.push(
      w.finish
        ? `Worlds over: ${STAGE_LABELS[w.finish]}.`
        : `At Worlds: ${w.stage === 'play-ins' ? 'Play-Ins' : w.stage === 'swiss' ? 'Swiss Stage' : 'Knockout'}${w.next ? `, next is ${w.next.label.toLowerCase()}` : ''}.`,
    );
  } else if (placement !== undefined && region) {
    lines.push(`Playoffs done: ${ord(placement)}. Qualified for Worlds (${placement <= region.directToSwiss ? 'Swiss Stage' : 'Play-Ins'}).`);
  } else if (run.playoffs) {
    lines.push(`In the playoffs${run.playoffMatch ? `: next is the ${run.playoffMatch.def.label.toLowerCase()}` : ''}.`);
  } else if (isSeasonOver(run.season)) {
    lines.push(`Regular season over: finished ${ord(pos)} of ${run.season.teams.length}.`);
  } else {
    lines.push(`Standing ${ord(pos)} of ${run.season.teams.length}, ${run.season.rounds.length - run.season.round} series left.`);
  }
  if (run.series) {
    const opp = oppTeam(run, run.series);
    const g = run.series.game;
    lines.push(
      `Series vs ${opp.name} in progress (${run.series.userWins}-${run.series.oppWins}${run.series.bestOf === 5 ? ', best of 5' : ''}). ` +
        (g?.match ? 'Game finished, recap waiting.' : g ? 'Champion draft in progress.' : ''),
    );
  } else if (!run.playoffs && !run.worlds) {
    const last = run.season.results[run.season.round - 1]?.find((x) => x && (x.a === 0 || x.b === 0));
    if (last) {
      const mine = last.a === 0 ? last.winsA : last.winsB;
      const theirs = last.a === 0 ? last.winsB : last.winsA;
      lines.push(`Last series: ${mine > theirs ? 'won' : 'lost'} ${mine}-${theirs} vs ${run.season.teams[last.a === 0 ? last.b : last.a].name}.`);
    }
  }
  return lines;
}
