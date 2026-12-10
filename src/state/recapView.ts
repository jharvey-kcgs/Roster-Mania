import { useSyncExternalStore } from 'react';

import type { SeriesRecap } from '@/engine/recap';

// The Series Recap being shown. Nothing here is saved: it is only the recap on screen.

export type RecapView = {
  recap: SeriesRecap;
  /** Where Continue goes: a route to dismiss back to, or nothing to just go back. */
  returnTo?: string;
  /** When set, each game can be watched again (Worlds games of other teams). */
  watch?: (gameIndex: number) => void;
};

let current: RecapView | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function showRecap(recap: SeriesRecap, returnTo?: string, watch?: (gameIndex: number) => void) {
  current = { recap, returnTo, watch };
  listeners.forEach((l) => l());
}

export function useRecapView(): RecapView | null {
  return useSyncExternalStore(subscribe, () => current, () => current);
}

/** A recap is worth showing when the series could have had more than one game. */
export const hasSeriesRecap = (r: SeriesRecap | undefined | null): r is SeriesRecap => !!r && (r.bestOf ?? r.games.length) > 1 && r.games.length > 0;
