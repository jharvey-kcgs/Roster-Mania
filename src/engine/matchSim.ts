import { comfort, draftEffect } from '@/engine/champComfort';
import { SYNERGY_MAX } from '@/engine/ratings';
import { randInt, weightedPick, type Rng } from '@/engine/rng';
import { ROLES, type Role } from '@/types/run';
import type { SeasonPlayer, SeasonTeam, Side } from '@/types/season';

// ---- Strength and win probability -------------------------------------
// Starting values: tune by simulation (scripts/simulate-season.ts).
/** Logistic scale: a gap of K*1.1 rating points is about a 73% win. */
export const WIN_K = 8;

export function winProbability(strengthA: number, strengthB: number, k = WIN_K): number {
  return 1 / (1 + Math.exp(-(strengthA - strengthB) / k));
}

/** Rating-only strength (no draft): mean rating plus chemistry. */
export function baseStrength(team: SeasonTeam, synergy: number): number {
  return team.players.reduce((s, p) => s + p.rating, 0) / team.players.length + synergy;
}

/** Strength of a drafted side: mean of (rating + champion comfort effect), plus chemistry. */
export function draftedStrength(
  players: readonly SeasonPlayer[],
  champions: Record<Role, string>,
  synergy: number,
): number {
  const sum = players.reduce(
    (s, p) => s + p.rating + draftEffect(comfort(p.year, p.playerId, p.role, champions[p.role])),
    0,
  );
  return sum / players.length + Math.min(SYNERGY_MAX, synergy);
}

// ---- Match timeline ------------------------------------------------------
export type MatchEventKind =
  | 'firstblood'
  | 'kill'
  | 'dragon'
  | 'herald'
  | 'tower'
  | 'inhibitor'
  | 'baron'
  | 'nexus';

export type MatchEvent = {
  /** Seconds into the game. */
  t: number;
  kind: MatchEventKind;
  side: Side; // the side that gained the point
  text: string;
};

export type PlayerLine = {
  side: Side;
  role: Role;
  handle: string;
  champion: string;
  kills: number;
  deaths: number;
  assists: number;
};

export type MatchResult = {
  winner: Side;
  durationSec: number;
  events: MatchEvent[];
  lines: PlayerLine[];
  totals: Record<Side, { kills: number; towers: number; dragons: number; barons: number }>;
};

type Lineup = Record<Side, { players: readonly SeasonPlayer[]; champions: Record<Role, string> }>;

const KILL_WEIGHT: Record<Role, number> = { top: 1, jungle: 1, mid: 1.25, adc: 1.35, support: 0.4 };
const DEATH_WEIGHT: Record<Role, number> = { top: 1, jungle: 1, mid: 0.9, adc: 0.9, support: 1.1 };
const ASSIST_WEIGHT: Record<Role, number> = { top: 0.8, jungle: 1.3, mid: 0.9, adc: 0.7, support: 1.5 };

const clock = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
const sideName = (s: Side) => (s === 'blue' ? 'Blue' : 'Red');
const foeOf = (s: Side): Side => (s === 'blue' ? 'red' : 'blue');

/**
 * Builds a timeline that agrees with an already decided result. The winner
 * gets most of the kills, towers and objectives, with enough noise that a
 * comeback or a close game can happen.
 * `winnerEdge` is the winner's win probability (higher = more one-sided).
 */
export function generateMatch(lineup: Lineup, winner: Side, winnerEdge: number, rng: Rng): MatchResult {
  const loser = foeOf(winner);
  const stomp = Math.max(0, Math.min(1, (winnerEdge - 0.5) * 2)); // 0 even, 1 very one-sided
  const durationSec = Math.round(1560 + rng() * 840 - stomp * 240);

  const lines: PlayerLine[] = (['blue', 'red'] as Side[]).flatMap((side) =>
    ROLES.map((role) => {
      const p = lineup[side].players.find((x) => x.role === role) as SeasonPlayer;
      return { side, role, handle: p.handle, champion: lineup[side].champions[role], kills: 0, deaths: 0, assists: 0 };
    }),
  );
  const lineOf = (side: Side, role: Role) => lines.find((l) => l.side === side && l.role === role) as PlayerLine;
  const ratingOf = (side: Side, role: Role) => (lineup[side].players.find((x) => x.role === role) as SeasonPlayer).rating;

  const events: MatchEvent[] = [];
  const totals = {
    blue: { kills: 0, towers: 0, dragons: 0, barons: 0 },
    red: { kills: 0, towers: 0, dragons: 0, barons: 0 },
  };

  // Kills: the winner takes 55 to 78 percent of them.
  const totalKills = randInt(14, 30, rng);
  const winnerShare = 0.55 + 0.2 * stomp + rng() * 0.05;
  const killTimes: number[] = [];
  for (let i = 0; i < totalKills; i++) {
    // Skirmishes early, more fights later.
    killTimes.push(Math.round(150 + (durationSec - 240) * Math.pow(rng(), 0.8)));
  }
  killTimes.sort((a, b) => a - b);
  killTimes.forEach((t, i) => {
    const killerSide: Side = rng() < winnerShare ? winner : loser;
    const victimSide = foeOf(killerSide);
    const killer = weightedPick(ROLES, (r) => KILL_WEIGHT[r] * ratingOf(killerSide, r), rng);
    const victim = weightedPick(ROLES, (r) => DEATH_WEIGHT[r] / ratingOf(victimSide, r), rng);
    const kl = lineOf(killerSide, killer);
    const vl = lineOf(victimSide, victim);
    kl.kills++;
    vl.deaths++;
    totals[killerSide].kills++;
    const helpers = ROLES.filter((r) => r !== killer && rng() < 0.55 * ASSIST_WEIGHT[r]);
    helpers.forEach((r) => lineOf(killerSide, r).assists++);
    events.push({
      t,
      kind: i === 0 ? 'firstblood' : 'kill',
      side: killerSide,
      text: `${i === 0 ? 'FIRST BLOOD! ' : ''}${kl.handle} (${kl.champion}) takes down ${vl.handle} (${vl.champion})`,
    });
  });

  const objectiveSide = (): Side => (rng() < 0.55 + 0.2 * stomp ? winner : loser);
  const add = (t: number, kind: MatchEventKind, side: Side, text: string) => {
    events.push({ t, kind, side, text });
  };

  // Dragons from 5:00 every 5 to 7 minutes; herald around 9 to 13.
  let dt = 300 + randInt(0, 60, rng);
  while (dt < durationSec - 240) {
    const s = objectiveSide();
    totals[s].dragons++;
    add(dt, 'dragon', s, `${sideName(s)} slays a dragon (${totals[s].dragons} total)`);
    dt += 300 + randInt(30, 150, rng);
  }
  add(randInt(540, 780, rng), 'herald', objectiveSide(), 'Rift Herald taken');

  // Towers: the winner takes 7 to 11, the loser 1 to 5, spread over the game.
  const winnerTowers = randInt(7, 11, rng) + (stomp > 0.6 ? 1 : 0);
  const loserTowers = randInt(1, 5, rng) - (stomp > 0.6 ? 1 : 0);
  const towerSide: Side[] = [
    ...Array<Side>(winnerTowers).fill(winner),
    ...Array<Side>(Math.max(0, loserTowers)).fill(loser),
  ];
  towerSide
    .map((s) => ({ s, t: randInt(660, durationSec - 120, rng) }))
    .sort((a, b) => a.t - b.t)
    .forEach(({ s, t }) => {
      totals[s].towers++;
      add(t, 'tower', s, `${sideName(s)} destroys a tower (${totals[s].towers} total)`);
    });

  // Baron once the game is long enough; inhibitors near the end.
  if (durationSec > 1500) {
    const s = rng() < 0.7 ? winner : loser;
    totals[s].barons++;
    add(randInt(1380, durationSec - 200, rng), 'baron', s, `${sideName(s)} takes Baron Nashor!`);
  }
  const inhibs = randInt(1, 3, rng);
  for (let i = 0; i < inhibs; i++) {
    add(durationSec - randInt(30, 150, rng), 'inhibitor', winner, `${sideName(winner)} breaks an inhibitor`);
  }
  if (rng() < 0.25) {
    add(randInt(1500, durationSec - 100, rng), 'inhibitor', loser, `${sideName(loser)} breaks an inhibitor`);
  }
  add(durationSec, 'nexus', winner, `${sideName(winner)} destroys the Nexus. Victory!`);

  events.sort((a, b) => a.t - b.t || (a.kind === 'nexus' ? 1 : 0) - (b.kind === 'nexus' ? 1 : 0));
  return { winner, durationSec, events, lines, totals };
}

export { clock as formatClock };
