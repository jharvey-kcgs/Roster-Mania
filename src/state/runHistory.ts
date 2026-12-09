import AsyncStorage from '@react-native-async-storage/async-storage';

import type { RunRecord } from '@/types/run';

const KEY = 'rosterMania.runs';
/** Home shows the last 5 runs, and that is all we keep. */
export const MAX_STORED_RUNS = 5;

const signature = (r: RunRecord) =>
  [r.region, r.endStage, r.seasonWins, r.seasonLosses, r.players.map((p) => `${p.playerId}${p.year}`).join(',')].join('|');

/** Drops exact duplicates (same run recorded twice), keeping the newest. */
function unique(runs: RunRecord[]): RunRecord[] {
  const seen = new Set<string>();
  return runs.filter((r) => {
    const key = signature(r);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function getRuns(): Promise<RunRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? unique(parsed as RunRecord[]).slice(0, MAX_STORED_RUNS) : [];
  } catch {
    return [];
  }
}

/** Newest first. */
export async function addRun(run: RunRecord): Promise<void> {
  const runs = await getRuns();
  const next = unique([run, ...runs]).slice(0, MAX_STORED_RUNS);
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
}

export async function clearRuns(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
