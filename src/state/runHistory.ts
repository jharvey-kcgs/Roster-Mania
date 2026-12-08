import AsyncStorage from '@react-native-async-storage/async-storage';

import type { RunRecord } from '@/types/run';

const KEY = 'rosterMania.runs';
/** Home shows the last 3; keep a few more in storage. */
export const MAX_STORED_RUNS = 20;

export async function getRuns(): Promise<RunRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RunRecord[]) : [];
  } catch {
    return [];
  }
}

/** Newest first. */
export async function addRun(run: RunRecord): Promise<void> {
  const runs = await getRuns();
  const next = [run, ...runs].slice(0, MAX_STORED_RUNS);
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
}

export async function clearRuns(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
