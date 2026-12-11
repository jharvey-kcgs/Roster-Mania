import AsyncStorage from '@react-native-async-storage/async-storage';

import type { RegionId } from '@/data/regions';
import type { RunPlayer } from '@/types/run';

/** Rerolls you get for the whole roster draft (not refreshed per team). */
export const REROLLS_PER_RUN = 3;

/** A roster draft in progress, saved so closing the app can't get you a free reroll or a way out of a locked team. */
export type DraftSave = {
  picks: RunPlayer[];
  /** The three team cards currently on offer (team ids). */
  optionIds: string[];
  /** Set once you tap a team: you are locked into choosing a player from it. */
  lockedTeamId: string | null;
  rerollsLeft: number;
};

const key = (region: string) => `rosterMania.draft.${region}`;
const VERSION = 1;

export async function loadDraft(region: RegionId | string): Promise<DraftSave | null> {
  try {
    const raw = await AsyncStorage.getItem(key(region));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.v !== VERSION || !parsed.draft) return null;
    const d = parsed.draft as DraftSave;
    if (!Array.isArray(d.picks) || !Array.isArray(d.optionIds)) return null;
    return d;
  } catch {
    return null;
  }
}

export function saveDraft(region: RegionId | string, draft: DraftSave) {
  void AsyncStorage.setItem(key(region), JSON.stringify({ v: VERSION, draft })).catch(() => undefined);
}

export function clearDraft(region: RegionId | string) {
  void AsyncStorage.removeItem(key(region)).catch(() => undefined);
}
