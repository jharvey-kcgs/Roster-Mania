import type { ImageSourcePropType } from 'react-native';

import type { RegionId } from '@/data/regions';
import type { Role } from '@/types/run';

export type TeamPlayer = {
  playerId: string;
  handle: string;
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
  starters: Record<Role, TeamPlayer>;
};
