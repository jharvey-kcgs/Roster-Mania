import type { TeamEntry } from '@/types/team';

// DEV SAMPLES ONLY. Stand-ins so the roster draft can be built and looked at
// before the real Worlds JSON exists. MAD Lions 2021 is the roster from the
// design mock; the other two are made-up placeholders. Replace this whole
// file's usage with the loader over the real region JSON files.
export const SAMPLE_TEAMS: TeamEntry[] = [
  {
    id: 'eu-mad-2021',
    name: 'MAD Lions',
    year: 2021,
    region: 'EU',
    starters: {
      top: { playerId: 'armut', handle: 'Armut' },
      jungle: { playerId: 'elyoya', handle: 'Elyoya' },
      mid: { playerId: 'humanoid', handle: 'Humanoid' },
      adc: { playerId: 'carzzy', handle: 'Carzzy' },
      support: { playerId: 'kaiser', handle: 'Kaiser' },
    },
  },
  {
    id: 'sample-a-2016',
    name: 'Sample Team A',
    year: 2016,
    region: 'KR',
    starters: {
      top: { playerId: 'sample-a-top', handle: 'TopOne' },
      jungle: { playerId: 'sample-a-jg', handle: 'JungleOne' },
      mid: { playerId: 'sample-a-mid', handle: 'MidOne' },
      adc: { playerId: 'sample-a-adc', handle: 'BotOne' },
      support: { playerId: 'sample-a-sup', handle: 'SuppOne' },
    },
  },
  {
    id: 'sample-b-2019',
    name: 'Sample Team B',
    year: 2019,
    region: 'CN',
    starters: {
      top: { playerId: 'sample-b-top', handle: 'TopTwo' },
      jungle: { playerId: 'sample-b-jg', handle: 'JungleTwo' },
      mid: { playerId: 'sample-b-mid', handle: 'MidTwo' },
      adc: { playerId: 'sample-b-adc', handle: 'BotTwo' },
      support: { playerId: 'sample-b-sup', handle: 'SuppTwo' },
    },
  },
];
