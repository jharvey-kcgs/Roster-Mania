import type { ImageSourcePropType } from 'react-native';

import type { RegionId } from '@/data/regions';
import type { Role } from '@/types/run';

export type TeamPlayer = {
  playerId: string;
  handle: string;
  /** 60 to 99, relative to the player's own year and role. */
  rating: number;
};

/**
 * One Worlds team-year, e.g. "MAD Lions 2021". The same org in a different
 * year is a different entry (different roster, often a different logo).
 */
export type TeamEntry = {
  id: string;
  name: string;
  year: number;
  region: RegionId;
  /**
   * Bundled logo (a `require(...)` result). The app makes no network
   * requests, so logos must ship inside the app. When missing, TeamCard
   * shows a monogram instead.
   */
  logo?: ImageSourcePropType;
  /** True for logos drawn for a light background: TeamCard puts a light disc behind them. */
  logoOnLight?: boolean;
  starters: Record<Role, TeamPlayer>;
};
