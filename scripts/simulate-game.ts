// Balance check for the game simulation: does the in-game result track the draft win chance?
// Run: npx tsx scripts/simulate-game.ts
import { generateMatch, teamGold, winProbability } from '../src/engine/matchSim';
import { seededRng } from '../src/engine/rng';
import { ROLES } from '../src/types/run';

const mk = (n: string) => ({
  players: ROLES.map((r) => ({ role: r, handle: n + r, rating: 80, playerId: n + r, year: 2020 })) as never,
  champions: Object.fromEntries(ROLES.map((r) => [r, 'Ahri'])) as never,
});
const lineup = { blue: mk('b'), red: mk('r') } as never;
const N = 4000;
console.log('gap  target  actual  avgMin  kills  baron/g  elder/g  comeback(gold lead @20 lost)');
for (const S of [-20, -12, -8, -4, 0, 4, 8, 12, 20]) {
  const rng = seededRng(1000 + S);
  let wins = 0, dur = 0, kills = 0, barons = 0, elders = 0, leads = 0, comebacks = 0;
  for (let i = 0; i < N; i++) {
    const m = generateMatch(lineup, S, rng);
    if (m.winner === 'blue') wins++;
    dur += m.durationSec / 60;
    kills += m.totals.blue.kills + m.totals.red.kills;
    barons += m.totals.blue.barons + m.totals.red.barons;
    elders += m.events.filter((e) => e.kind === 'elder').length;
    if (m.durationSec > 1200) {
      const lead = teamGold(m, 'blue', 1200) - teamGold(m, 'red', 1200);
      if (Math.abs(lead) > 2000) {
        leads++;
        if ((lead > 0) !== (m.winner === 'blue')) comebacks++;
      }
    }
  }
  console.log(
    `${String(S).padStart(3)}  ${(winProbability(S, 0) * 100).toFixed(0).padStart(5)}%  ${((wins / N) * 100).toFixed(0).padStart(5)}%  ${(dur / N).toFixed(1).padStart(6)}  ${(kills / N).toFixed(1).padStart(5)}  ${(barons / N).toFixed(2).padStart(6)}  ${(elders / N).toFixed(2).padStart(6)}  ${leads ? ((comebacks / leads) * 100).toFixed(0) + '%' : '-'}`,
  );
}
