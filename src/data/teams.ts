import type { ImageSourcePropType } from 'react-native';

// Change this one import when the hand-edited file replaces the generated one.
import worldsJson from '../../data-src/worlds-teams.json';
import { TEAM_LOGOS } from '@/data/teamLogos';
import type { RegionId } from '@/data/regions';
import type { Role } from '@/types/run';
import type { TeamEntry } from '@/types/team';

type JsonPlayer = { username: string; role: string; rating?: number | null };
type JsonTeam = { name: string; logo?: string; logoOnLight?: boolean; players: JsonPlayer[] };
type WorldsFile = { years: Record<string, Record<string, Record<string, JsonTeam>>> };

const ROLE_BY_JSON: Record<string, Role> = {
  Top: 'top',
  Jungle: 'jungle',
  Mid: 'mid',
  ADC: 'adc',
  Support: 'support',
};
const DEFAULT_RATING = 70; // only used if a rating is missing in the JSON
const REGION_IDS: RegionId[] = ['NA', 'EU', 'KR', 'CN', 'LCP', 'BR'];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function build(file: WorldsFile): TeamEntry[] {
  const out: TeamEntry[] = [];
  for (const [year, regions] of Object.entries(file.years)) {
    for (const [region, teams] of Object.entries(regions)) {
      if (!REGION_IDS.includes(region as RegionId)) continue; // skips UNKNOWN
      for (const [id, t] of Object.entries(teams)) {
        const starters = {} as TeamEntry['starters'];
        for (const p of t.players) {
          const role = ROLE_BY_JSON[p.role];
          if (role) starters[role] = {
              playerId: slug(p.username),
              handle: p.username,
              rating: typeof p.rating === 'number' ? p.rating : DEFAULT_RATING,
            };
        }
        if (Object.keys(starters).length !== 5) continue; // incomplete roster: skip
        const logo: ImageSourcePropType | undefined = TEAM_LOGOS[`${year}/${region}/${id}`];
        out.push({
          id: `${year}-${id}`,
          name: t.name,
          year: Number(year),
          region: region as RegionId,
          logo,
          logoOnLight: t.logoOnLight === true,
          starters,
        });
      }
    }
  }
  return out;
}

export const ALL_TEAMS: TeamEntry[] = build(worldsJson as unknown as WorldsFile);

export function getTeamsForRegion(region: RegionId): TeamEntry[] {
  return ALL_TEAMS.filter((t) => t.region === region);
}
