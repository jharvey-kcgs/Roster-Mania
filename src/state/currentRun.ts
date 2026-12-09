import { useSyncExternalStore } from 'react';

import { REGIONS, type RegionId } from '@/data/regions';
import { ALL_TEAMS, getTeamsForRegion } from '@/data/teams';
import { newDraft, applyPick, isDraftDone, runAuto, type DraftState } from '@/engine/draft';
import { draftedStrength, generateMatch, winProbability, type MatchResult } from '@/engine/matchSim';
import { createSeason, isSeasonOver, resolveRound, simUserSeries, userPair } from '@/engine/season';
import type { Role, RunPlayer } from '@/types/run';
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
  game?: GameState;
};

export type CurrentRun = {
  region: RegionId;
  roster: RunPlayer[];
  synergy: number;
  season: Season;
  series?: SeriesState;
};

let state: CurrentRun | null = null;
const listeners = new Set<() => void>();
const set = (next: CurrentRun | null) => {
  state = next;
  listeners.forEach((l) => l());
};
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
  set(null);
}

/** Side for game n (1-based): random first side, then alternate; game 3 is a coin flip. */
function sideFor(series: SeriesState, gameNumber: number): Side {
  if (gameNumber === 3) return rng() < 0.5 ? 'blue' : 'red';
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
  const userWon = rng() < p;
  const winner: Side = userWon ? side : foe(side);
  const edge = userWon ? p : 1 - p;
  const match = generateMatch(
    {
      blue: { players: draft.players.blue, champions: champs('blue') },
      red: { players: draft.players.red, champions: champs('red') },
    },
    winner,
    edge,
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
    game: undefined,
  };
  const need = Math.ceil(run.season.bestOf / 2);
  if (updated.userWins >= need || updated.oppWins >= need) {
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
