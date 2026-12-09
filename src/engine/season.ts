import { baseStrength, winProbability } from '@/engine/matchSim';
import { SYNERGY_MAX } from '@/engine/ratings';
import { shuffle, type Rng } from '@/engine/rng';
import { ROLES } from '@/types/run';
import type { RunPlayer } from '@/types/run';
import type { Season, SeasonPlayer, SeasonTeam, SeriesResult } from '@/types/season';
import type { RegionConfig } from '@/data/regions';
import type { TeamEntry } from '@/types/team';

/** AI teams are full team-years, so they get the maximum chemistry. */
export const AI_SYNERGY = SYNERGY_MAX;

export function teamFromEntry(t: TeamEntry): SeasonTeam {
  return {
    id: t.id,
    name: t.name,
    subtitle: String(t.year),
    logo: t.logo,
    logoOnLight: t.logoOnLight,
    isUser: false,
    players: ROLES.map((role) => {
      const s = t.starters[role];
      return { role, playerId: s.playerId, handle: s.handle, rating: s.rating, year: t.year };
    }),
  };
}

export function userTeam(roster: readonly RunPlayer[]): SeasonTeam {
  const players: SeasonPlayer[] = ROLES.map((role) => {
    const p = roster.find((x) => x.role === role) as RunPlayer;
    return { role, playerId: p.playerId, handle: p.handle, rating: p.rating, year: p.year };
  });
  return { id: 'you', name: 'Your Roster', subtitle: '', isUser: true, players };
}

/**
 * Round-robin rounds (circle method) for an even number of teams. If the
 * season has more series than one round robin, the rounds repeat in a new order.
 */
export function buildRounds(teamCount: number, seriesPerSeason: number, rng: Rng): [number, number][][] {
  const ids = shuffle(Array.from({ length: teamCount }, (_, i) => i), rng);
  const cycle: [number, number][][] = [];
  const arr = ids.slice();
  for (let r = 0; r < teamCount - 1; r++) {
    const round: [number, number][] = [];
    for (let i = 0; i < teamCount / 2; i++) {
      const a = arr[i];
      const b = arr[teamCount - 1 - i];
      round.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    cycle.push(round);
    arr.splice(1, 0, arr.pop() as number); // rotate all but the first
  }
  const rounds: [number, number][][] = [];
  while (rounds.length < seriesPerSeason) {
    for (const round of shuffle(cycle, rng)) {
      if (rounds.length < seriesPerSeason) rounds.push(round);
    }
  }
  return rounds;
}

/** Opponents are random distinct team-years from the region's Worlds teams. */
export function createSeason(
  region: RegionConfig,
  roster: readonly RunPlayer[],
  pool: readonly TeamEntry[],
  rng: Rng,
): Season {
  const opponents = shuffle(pool, rng).slice(0, region.leagueSize - 1).map(teamFromEntry);
  const teams = [userTeam(roster), ...opponents];
  const rounds = buildRounds(teams.length, region.seriesPerSeason, rng);
  return {
    region: region.id,
    teams,
    rounds,
    results: rounds.map((r) => r.map(() => undefined)),
    round: 0,
    bestOf: 3,
  };
}

/** Where the user's pair sits in a round: [pairIndex, userIsA]. */
export function userPair(season: Season, round = season.round): { pair: number; opponent: number; userIsA: boolean } | undefined {
  const pairs = season.rounds[round];
  if (!pairs) return undefined;
  for (let i = 0; i < pairs.length; i++) {
    const [a, b] = pairs[i];
    if (a === 0) return { pair: i, opponent: b, userIsA: true };
    if (b === 0) return { pair: i, opponent: a, userIsA: false };
  }
  return undefined;
}

export function teamBaseStrength(season: Season, index: number, userSynergy: number): number {
  const team = season.teams[index];
  return baseStrength(team, team.isUser ? userSynergy : AI_SYNERGY);
}

/** Rating-only series: games until someone has won the majority. */
export function simSeries(strengthA: number, strengthB: number, bestOf: number, rng: Rng): { winsA: number; winsB: number } {
  const need = Math.ceil(bestOf / 2);
  const p = winProbability(strengthA, strengthB);
  let winsA = 0;
  let winsB = 0;
  while (winsA < need && winsB < need) {
    if (rng() < p) winsA++;
    else winsB++;
  }
  return { winsA, winsB };
}

/**
 * Finishes the user's current round. `userResult` is the user's series result
 * (from interactive games, or simulated). Every other pair in the round is
 * simulated on rating alone. Returns a new season with the round advanced.
 */
export function resolveRound(
  season: Season,
  userWins: number,
  oppWins: number,
  userSynergy: number,
  rng: Rng,
): Season {
  const r = season.round;
  const up = userPair(season, r);
  const results = season.results.map((row) => row.slice());
  season.rounds[r].forEach(([a, b], i) => {
    if (up && i === up.pair) {
      results[r][i] = up.userIsA
        ? { a, b, winsA: userWins, winsB: oppWins }
        : { a, b, winsA: oppWins, winsB: userWins };
    } else {
      const s = simSeries(teamBaseStrength(season, a, userSynergy), teamBaseStrength(season, b, userSynergy), season.bestOf, rng);
      results[r][i] = { a, b, ...s };
    }
  });
  return { ...season, results, round: r + 1 };
}

/** Simulates the user's series on rating alone (the SIM button). */
export function simUserSeries(season: Season, userSynergy: number, rng: Rng): { userWins: number; oppWins: number } {
  const up = userPair(season);
  if (!up) return { userWins: 0, oppWins: 0 };
  const s = simSeries(teamBaseStrength(season, 0, userSynergy), teamBaseStrength(season, up.opponent, userSynergy), season.bestOf, rng);
  return { userWins: s.winsA, oppWins: s.winsB };
}

export type StandingRow = {
  team: number;
  seriesWins: number;
  seriesLosses: number;
  gamesWon: number;
  gamesLost: number;
};

/** Series wins, then game differential, then head-to-head, then seed. */
export function standings(season: Season): StandingRow[] {
  const rows: StandingRow[] = season.teams.map((_, team) => ({ team, seriesWins: 0, seriesLosses: 0, gamesWon: 0, gamesLost: 0 }));
  const h2h = new Map<string, number>(); // "a>b" -> series a won against b
  for (const round of season.results) {
    for (const res of round) {
      if (!res) continue;
      const ra = rows[res.a];
      const rb = rows[res.b];
      ra.gamesWon += res.winsA;
      ra.gamesLost += res.winsB;
      rb.gamesWon += res.winsB;
      rb.gamesLost += res.winsA;
      const [w, l] = res.winsA > res.winsB ? [res.a, res.b] : [res.b, res.a];
      rows[w].seriesWins++;
      rows[l].seriesLosses++;
      h2h.set(`${w}>${l}`, (h2h.get(`${w}>${l}`) ?? 0) + 1);
    }
  }
  return rows.sort(
    (x, y) =>
      y.seriesWins - x.seriesWins ||
      y.gamesWon - y.gamesLost - (x.gamesWon - x.gamesLost) ||
      (h2h.get(`${y.team}>${x.team}`) ?? 0) - (h2h.get(`${x.team}>${y.team}`) ?? 0) ||
      x.team - y.team,
  );
}

export const isSeasonOver = (s: Season) => s.round >= s.rounds.length;

export type { SeriesResult };
