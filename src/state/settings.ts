import AsyncStorage from '@react-native-async-storage/async-storage';

export type ViewerSpeed = 1 | 2;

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
    const saved = JSON.parse(raw) as Partial<Settings> & { viewerSpeed?: number };
    // 4x was removed: it maps to the fastest speed left.
    const viewerSpeed: ViewerSpeed = saved.viewerSpeed === 1 ? 1 : saved.viewerSpeed ? 2 : DEFAULT_SETTINGS.viewerSpeed;
    return { ...DEFAULT_SETTINGS, ...saved, viewerSpeed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
