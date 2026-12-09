import type { ImageSourcePropType } from 'react-native';

import type { RegionId } from '@/data/regions';
import type { Role } from '@/types/run';

export type SeasonPlayer = {
  role: Role;
  playerId: string;
  handle: string;
  rating: number;
  /** The year this player's rating and champion history come from. */
  year: number;
};

export type SeasonTeam = {
  id: string;
  name: string;
  /** Shown under the name, e.g. "2021" (empty for the player's roster). */
  subtitle: string;
  logo?: ImageSourcePropType;
  logoOnLight?: boolean;
  isUser: boolean;
  /** Chemistry bonus (0 to 3) from players who were teammates. */
  synergy: number;
  players: SeasonPlayer[]; // always in ROLES order
};

export type SeriesResult = { a: number; b: number; winsA: number; winsB: number };

export type Season = {
  region: RegionId;
  teams: SeasonTeam[]; // index 0 is the player
  /** rounds[r] is a list of [teamIndexA, teamIndexB] pairs. */
  rounds: [number, number][][];
  /** results[r][p] once played. */
  results: (SeriesResult | undefined)[][];
  /** Index of the round the player plays next; equals rounds.length when done. */
  round: number;
  bestOf: number;
};

export type Side = 'blue' | 'red';
