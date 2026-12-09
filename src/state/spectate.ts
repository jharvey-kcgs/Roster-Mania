import { useSyncExternalStore } from 'react';

import { buildAiGame } from '@/engine/spectate';
import type { DraftState } from '@/engine/draft';
import type { MatchResult } from '@/engine/matchSim';
import type { WorldsMatchRow, WorldsState } from '@/engine/worlds';
import type { Side } from '@/types/season';

// Watching another Worlds series. Nothing here is saved: it is rebuilt from the
// recorded result each time, so watching never changes the tournament.

export type Spectate = {
  token: string;
  match: MatchResult;
  /** The champion draft this game was played from (for the draft replay). */
  draft: DraftState;
  /** True when watching the next Worlds match from the hub (the recap then returns to the hub). */
  follow: boolean;
  /** The side of the first-listed team (A) in this game. */
  aSide: Side;
  names: Record<Side, string>;
  label: string;
  gameNumber: number;
  gameCount: number;
  /** Series score after this game, from A's point of view. */
  scoreA: number;
  scoreB: number;
  nameA: string;
  nameB: string;
  row: WorldsMatchRow;
  gameIndex: number;
};

let current: Spectate | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const emit = () => listeners.forEach((l) => l());

export function useSpectate(): Spectate | null {
  return useSyncExternalStore(subscribe, () => current, () => current);
}

export function clearSpectate() {
  current = null;
  emit();
}

/** Games of a recorded series, in order (older saves without an order fall back to A-then-B). */
export function gamesOf(row: WorldsMatchRow): ('a' | 'b')[] {
  if (row.games && row.games.length === row.winsA + row.winsB) return row.games;
  return [...Array<'a'>(row.winsA).fill('a'), ...Array<'b'>(row.winsB).fill('b')];
}

export function startSpectate(worlds: WorldsState, row: WorldsMatchRow, gameIndex = 0, follow = false) {
  const a = worlds.teams[row.a];
  const b = worlds.teams[row.b];
  const order = gamesOf(row);
  const { match, aSide, draft } = buildAiGame(a, b, order, gameIndex, `${row.stage}|${row.id}|${row.a}|${row.b}`);
  const upto = order.slice(0, gameIndex + 1);
  current = {
    token: `${row.stage}|${row.id}|${row.a}|${row.b}|${gameIndex}`,
    match,
    draft,
    follow,
    aSide,
    names: { [aSide]: a.name, [aSide === 'blue' ? 'red' : 'blue']: b.name } as Record<Side, string>,
    label: row.label,
    gameNumber: gameIndex + 1,
    gameCount: order.length,
    scoreA: upto.filter((x) => x === 'a').length,
    scoreB: upto.filter((x) => x === 'b').length,
    nameA: a.name,
    nameB: b.name,
    row,
    gameIndex,
  };
  emit();
}
