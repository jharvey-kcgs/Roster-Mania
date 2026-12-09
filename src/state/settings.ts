import AsyncStorage from '@react-native-async-storage/async-storage';

export type ViewerSpeed = 1 | 2 | 4;

export type Settings = {
  viewerSpeed: ViewerSpeed;
  /** Skip the match viewer and go straight to the recap. */
  alwaysSkipViewer: boolean;
  /** Show champion comfort badges during the draft. */
  draftHints: boolean;
  /** Show a rating tier (S to D) next to players while drafting your roster. */
  ratingHints: boolean;
  /** Fearless draft: a champion played in one game of a series is locked for the rest of it. */
  fearless: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  viewerSpeed: 1,
  alwaysSkipViewer: false,
  draftHints: true,
  ratingHints: false,
  fearless: true,
};

const KEY = 'rosterMania.settings';

export async function getSettings(): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
