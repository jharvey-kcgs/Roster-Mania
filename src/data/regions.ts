// Region rules. Numbers come from the real lolesports regular-season
// series counts and Worlds slot allocations agreed for the game (see
// Roster-Mania-Roadmap.md, decisions 2 to 4).
//
// Historical regions (LMS, PCS, VCS, LJL, ...) fold into LCP. Teams from
// TCL, CIS, LLA and OCE are ignored.

export type RegionId = 'NA' | 'EU' | 'KR' | 'CN' | 'LCP' | 'BR';

export type RegionConfig = {
  id: RegionId;
  name: string;
  league: string;
  /** Teams in the regional league. */
  leagueSize: number;
  /** Bo3 series played in the regular season. */
  seriesPerSeason: number;
  /** Teams that make the Bo5 regional playoffs. */
  playoffTeams: number;
  /** Teams this region sends to Worlds. */
  worldsSlots: number;
  /** Finish 1..directToSwiss goes straight to the Swiss stage. */
  directToSwiss: number;
  /** The remaining Worlds slots start in the Play-Ins. */
  toPlayIns: number;
};

export const REGIONS: RegionConfig[] = [
  { id: 'NA', name: 'North America', league: 'LCS', leagueSize: 8, seriesPerSeason: 7, playoffTeams: 6, worldsSlots: 3, directToSwiss: 2, toPlayIns: 1 },
  { id: 'EU', name: 'Europe', league: 'LEC', leagueSize: 10, seriesPerSeason: 9, playoffTeams: 8, worldsSlots: 3, directToSwiss: 2, toPlayIns: 1 },
  { id: 'KR', name: 'Korea', league: 'LCK', leagueSize: 10, seriesPerSeason: 26, playoffTeams: 8, worldsSlots: 4, directToSwiss: 4, toPlayIns: 0 },
  { id: 'CN', name: 'China', league: 'LPL', leagueSize: 16, seriesPerSeason: 14, playoffTeams: 8, worldsSlots: 4, directToSwiss: 4, toPlayIns: 0 },
  { id: 'LCP', name: 'Asia-Pacific', league: 'LCP', leagueSize: 8, seriesPerSeason: 7, playoffTeams: 6, worldsSlots: 3, directToSwiss: 2, toPlayIns: 1 },
  { id: 'BR', name: 'Brazil', league: 'CBLOL', leagueSize: 8, seriesPerSeason: 7, playoffTeams: 6, worldsSlots: 2, directToSwiss: 1, toPlayIns: 1 },
];

export const WORLDS = {
  /** 4 Play-In teams (one each from NA, EU, LCP and BR), double elimination Bo3, 1 advances. */
  playInTeams: 4,
  playInAdvance: 1,
  /** 15 direct (the regions' `directToSwiss`) + the Play-In winner. */
  swissTeams: 16,
  /** Top 8 of the Swiss stage (3 wins), double elimination Bo5. */
  knockoutTeams: 8,
} as const;

export function getRegion(id: RegionId): RegionConfig {
  const region = REGIONS.find((r) => r.id === id);
  if (!region) throw new Error(`Unknown region: ${id}`);
  return region;
}
