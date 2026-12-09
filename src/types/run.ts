import type { RegionId } from '@/data/regions';

export type Role = 'top' | 'jungle' | 'mid' | 'adc' | 'support';

export const ROLES: Role[] = ['top', 'jungle', 'mid', 'adc', 'support'];

export const ROLE_LABELS: Record<Role, string> = {
  top: 'Top',
  jungle: 'Jungle',
  mid: 'Mid',
  adc: 'ADC',
  support: 'Support',
};

/** Where a run ended, from earliest to furthest. */
export type RunStage =
  | 'missed-playoffs'
  | 'lost-playoffs'
  | 'qualified'
  | 'play-ins'
  | 'swiss'
  | 'quarterfinals'
  | 'semifinals'
  | 'finals'
  | 'champion';

export const STAGE_LABELS: Record<RunStage, string> = {
  'missed-playoffs': 'Missed Playoffs',
  'lost-playoffs': 'Lost in Playoffs',
  qualified: 'Qualified for Worlds',
  'play-ins': 'Out in Play-Ins',
  swiss: 'Out in Swiss',
  quarterfinals: 'Out in Quarterfinals',
  semifinals: 'Out in Semifinals',
  finals: 'Lost the Finals',
  champion: 'World Champion',
};

export type RunPlayer = {
  role: Role;
  playerId: string;
  handle: string;
  teamId: string;
  teamName: string;
  year: number;
  /** 60 to 99. Hidden while drafting; revealed on the roster summary. */
  rating: number;
};

export type RunRecord = {
  id: string;
  /** ISO date string. */
  date: string;
  region: RegionId;
  players: RunPlayer[];
  seasonWins: number;
  seasonLosses: number;
  endStage: RunStage;
};
