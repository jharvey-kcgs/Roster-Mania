// Balance check: how does a typical drafter do over a regional season?
//   npx tsx scripts/simulate-season.ts [runs]
// Bots: "greedy" takes the highest-rated open player from 3 teams each draw;
// "random" takes any player. Series are simulated on rating (no champion draft).
import { REGIONS } from '../src/data/regions';
import { getTeamsForRegion } from '../src/data/teams';
import { drawTeams } from '../src/engine/rosterDraw';
import { createSeason, isSeasonOver, resolveRound, simUserSeries, standings } from '../src/engine/season';
import { synergyBonus, synergyPairs } from '../src/engine/ratings';
import { ALL_TEAMS } from '../src/data/teams';
import { seededRng } from '../src/engine/rng';
import { ROLES, type RunPlayer } from '../src/types/run';

const runs = Number(process.argv[2] ?? 300);
const rng = seededRng(12345);

function draft(poolTeams: ReturnType<typeof getTeamsForRegion>, bot: 'greedy' | 'random'): RunPlayer[] {
  const picks: RunPlayer[] = [];
  while (picks.length < 5) {
    const open = ROLES.filter((r) => !picks.some((p) => p.role === r));
    const teams = drawTeams(poolTeams, 3, rng);
    const options = teams.flatMap((t) =>
      open.map((role) => ({ t, role, s: t.starters[role] })),
    );
    const o = bot === 'greedy' ? options.sort((a, b) => b.s.rating - a.s.rating)[0] : options[Math.floor(rng() * options.length)];
    picks.push({ role: o.role, playerId: o.s.playerId, handle: o.s.handle, teamId: o.t.id, teamName: o.t.name, year: o.t.year, rating: o.s.rating });
  }
  return picks;
}

for (const bot of ['greedy', 'random'] as const) {
  console.log(`\n== ${bot} drafter, ${runs} seasons per region ==`);
  for (const region of REGIONS) {
    const pool = getTeamsForRegion(region.id);
    let playoffs = 0, top1 = 0, winPct = 0, ovr = 0;
    for (let i = 0; i < runs; i++) {
      const roster = draft(pool, bot);
      const syn = synergyBonus(synergyPairs(roster, ALL_TEAMS).length);
      let season = createSeason(region, roster, pool, rng);
      while (!isSeasonOver(season)) {
        const r = simUserSeries(season, syn, rng);
        season = resolveRound(season, r.userWins, r.oppWins, syn, rng);
      }
      const table = standings(season);
      const pos = table.findIndex((x) => x.team === 0);
      const me = table[pos];
      if (pos < region.playoffTeams) playoffs++;
      if (pos === 0) top1++;
      winPct += me.seriesWins / (me.seriesWins + me.seriesLosses);
      ovr += roster.reduce((s, p) => s + p.rating, 0) / 5;
    }
    console.log(
      `${region.league.padEnd(6)} pool ${String(pool.length).padStart(3)}  roster avg ${(ovr / runs).toFixed(1)}  series win ${(100 * winPct / runs).toFixed(0)}%  playoffs ${(100 * playoffs / runs).toFixed(0)}%  first place ${(100 * top1 / runs).toFixed(0)}%`,
    );
  }
}
