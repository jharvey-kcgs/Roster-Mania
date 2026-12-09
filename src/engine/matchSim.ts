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
  | 'spawn'
  | 'dragon'
  | 'elder'
  | 'grubs'
  | 'herald'
  | 'tower'
  | 'inhibitor'
  | 'baron'
  | 'nexus';

export type MatchEvent = {
  /** Seconds into the game. */
  t: number;
  kind: MatchEventKind;
  side: Side | null; // the side that gained the point; null for neutral spawn events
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
  /** Minions killed (including jungle camps). Optional so older saved games still load. */
  cs?: number;
  /** Gold earned; the five players of a side add up to teamGold at the end of the game. */
  gold?: number;
};

export type MatchResult = {
  winner: Side;
  durationSec: number;
  events: MatchEvent[];
  lines: PlayerLine[];
  totals: Record<Side, { kills: number; towers: number; dragons: number; barons: number }>;
  /** Farm speed per side (about 1). Optional so older saved games still load. */
  farmMult?: Record<Side, number>;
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

  const pg: Record<string, number> = {}; // event gold per player
  const give = (side: Side, role: Role, amt: number) => {
    pg[`${side}-${role}`] = (pg[`${side}-${role}`] ?? 0) + amt;
  };
  const giveAll = (side: Side, amt: number) => ROLES.forEach((r) => give(side, r, amt));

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
    // 300 to the killer (+100 first blood) and a 150 assist pool split among helpers.
    give(killerSide, killer, i === 0 ? 400 : 300);
    if (helpers.length) helpers.forEach((r) => give(killerSide, r, 150 / helpers.length));
    else give(killerSide, killer, 150);
    events.push({
      t,
      kind: i === 0 ? 'firstblood' : 'kill',
      side: killerSide,
      text: `${i === 0 ? 'FIRST BLOOD! ' : ''}${kl.handle} (${kl.champion}) takes down ${vl.handle} (${vl.champion})`,
    });
  });

  const objectiveSide = (): Side => (rng() < 0.55 + 0.2 * stomp ? winner : loser);
  const add = (t: number, kind: MatchEventKind, side: Side | null, text: string) => {
    events.push({ t, kind, side, text });
  };

  // Neutral timers (from the game): minions 0:30, drake 5:00 then 5 min after each kill,
  // Void Grubs 8:00, Rift Herald 15:00, Baron 20:00, Elder at 4 drakes or 35:00.
  const ELDER_TIMER = 2100;
  const endBuffer = durationSec - 60;
  add(30, 'spawn', null, 'Minions spawn');

  let drakeSpawn = 300;
  let elderSpawned = false;
  while (!elderSpawned && drakeSpawn < Math.min(endBuffer, ELDER_TIMER)) {
    add(drakeSpawn, 'spawn', null, 'Dragon spawns');
    const takeT = drakeSpawn + randInt(20, 150, rng);
    if (takeT > endBuffer) break;
    const s = objectiveSide();
    totals[s].dragons++;
    add(takeT, 'dragon', s, `${sideName(s)} slays a dragon (${totals[s].dragons} total)`);
    if (totals[s].dragons >= 4) {
      elderSpawned = true;
      add(takeT, 'spawn', null, 'Elder Dragon spawns');
      const elderT = takeT + randInt(40, 160, rng);
      if (elderT < endBuffer) {
        const es = objectiveSide();
        add(elderT, 'elder', es, `${sideName(es)} slays the Elder Dragon!`);
      }
    }
    drakeSpawn = takeT + 300;
  }
  if (!elderSpawned && durationSec > ELDER_TIMER + 60) {
    add(ELDER_TIMER, 'spawn', null, 'Elder Dragon spawns');
    const elderT = ELDER_TIMER + randInt(30, 150, rng);
    if (elderT < endBuffer) {
      const es = objectiveSide();
      add(elderT, 'elder', es, `${sideName(es)} slays the Elder Dragon!`);
    }
  }

  add(480, 'spawn', null, 'Void Grubs spawn');
  {
    // Three grubs in total: one team can take all three, or they can split.
    let gs = objectiveSide();
    let gt = 480 + randInt(40, 200, rng);
    for (let n = 1; n <= 3; n++) {
      add(gt, 'grubs', gs, `${sideName(gs)} takes a Void Grub (${n} of 3)`);
      if (rng() >= 0.6) gs = objectiveSide();
      gt += randInt(10, 70, rng);
    }
  }

  if (durationSec > 960 + 120) {
    add(900, 'spawn', null, 'Rift Herald spawns');
    const hs = objectiveSide();
    add(Math.min(endBuffer, 900 + randInt(30, 240, rng)), 'herald', hs, `${sideName(hs)} takes the Rift Herald`);
  }

  if (durationSec > 1200 + 150) {
    add(1200, 'spawn', null, 'Baron Nashor spawns');
    const bs: Side = rng() < 0.7 ? winner : loser;
    totals[bs].barons++;
    add(Math.min(durationSec - 100, 1200 + randInt(40, 500, rng)), 'baron', bs, `${sideName(bs)} takes Baron Nashor!`);
  }

  // Towers: 11 per team. The winner takes 7 to 11, the loser 1 to 5, spread over the game.
  const winnerTowers = Math.min(11, randInt(7, 11, rng) + (stomp > 0.6 ? 1 : 0));
  const loserTowers = Math.max(0, randInt(1, 5, rng) - (stomp > 0.6 ? 1 : 0));
  const towerSide: Side[] = [...Array<Side>(winnerTowers).fill(winner), ...Array<Side>(loserTowers).fill(loser)];
  const towerCount: Record<Side, number> = { blue: 0, red: 0 };
  towerSide
    .map((s) => ({ s, t: randInt(660, durationSec - 120, rng) }))
    .sort((a, b) => a.t - b.t)
    .forEach(({ s, t }) => {
      totals[s].towers++;
      towerCount[s]++;
      add(t, 'tower', s, `${sideName(s)} destroys a tower (${towerCount[s]} of 11)`);
    });

  // Inhibitors: 3 per team, back up 5 minutes after they fall.
  const inhibTimes: { s: Side; t: number }[] = [];
  const winnerInhibs = randInt(1, 3, rng);
  for (let i = 0; i < winnerInhibs; i++) inhibTimes.push({ s: winner, t: durationSec - randInt(30, 150, rng) });
  if (rng() < 0.25) inhibTimes.push({ s: loser, t: randInt(1500, durationSec - 100, rng) });
  const inhibCount: Record<Side, number> = { blue: 0, red: 0 };
  inhibTimes
    .sort((a, b) => a.t - b.t)
    .forEach(({ s, t }) => {
      inhibCount[s]++;
      add(t, 'inhibitor', s, `${sideName(s)} breaks an inhibitor (${inhibCount[s]} of 3)`);
      if (t + 300 < durationSec) add(t + 300, 'spawn', null, `${sideName(foeOf(s))}'s inhibitor respawns`);
    });
  add(durationSec, 'nexus', winner, `${sideName(winner)} destroys the Nexus. Victory!`);

  events.sort((a, b) => a.t - b.t || (a.kind === 'nexus' ? 1 : 0) - (b.kind === 'nexus' ? 1 : 0));
  const farmMult = { blue: 1, red: 1 } as Record<Side, number>;
  farmMult[winner] = 1.03 + 0.06 * stomp;
  farmMult[loser] = 0.97 - 0.03 * stomp;

  // Objective, tower and inhibitor gold per player (kill gold was added above).
  for (const e of events) {
    if (!e.side) continue;
    const s = e.side;
    if (e.kind === 'tower') giveAll(s, 120);
    else if (e.kind === 'inhibitor') giveAll(s, 10);
    else if (e.kind === 'dragon') give(s, 'jungle', 25);
    else if (e.kind === 'grubs') give(s, 'jungle', 30);
    else if (e.kind === 'herald') {
      giveAll(s, 20);
      give(s, 'jungle', 100);
    } else if (e.kind === 'baron') {
      giveAll(s, 300);
      give(s, 'jungle', 25);
    } else if (e.kind === 'elder') {
      giveAll(s, 250);
      give(s, 'jungle', 100);
    }
  }

  const result: MatchResult = { winner, durationSec, events, lines, totals, farmMult };
  const passive = durationSec > 110 ? ((durationSec - 110) / 10) * 20.4 : 0;
  for (const side of ['blue', 'red'] as Side[]) {
    const weights = ROLES.map((r) => FARM_WEIGHT[r] * (0.85 + (0.3 * (ratingOf(side, r) - 60)) / 40));
    const wSum = weights.reduce((a, b) => a + b, 0);
    const teamFarm = durationSec > 65 ? ((durationSec - 65) / 60) * FARM_PER_MIN * farmMult[side] : 0;
    ROLES.forEach((r, i) => {
      const l = lineOf(side, r);
      const farmGold = (teamFarm * weights[i]) / wSum;
      l.cs = Math.round(farmGold / GOLD_PER_CS[r]);
      l.gold = Math.round(500 + passive + farmGold + (pg[`${side}-${r}`] ?? 0));
    });
    // Rounding: make the five players add up to the team total exactly.
    const sum = ROLES.reduce((a, r) => a + (lineOf(side, r).gold as number), 0);
    (lineOf(side, 'adc').gold as number) += teamGold(result, side, durationSec) - sum;
  }
  return result;
}

// ---- Team gold ------------------------------------------------------------
// Team gold at time t: starting gold, passive income (20.4g per 10s from 1:50 for
// each of five players), farm at about the pro average (~880g/min (scaled up from 759 so totals match pro games) per team from
// 1:05), plus gold from kills, structures and objectives. Kill gold counts 300
// plus the 150 assist pool; towers use an average of about 600 (incl. plates).
const EVENT_GOLD: Partial<Record<MatchEventKind, number>> = {
  kill: 450,
  firstblood: 550,
  tower: 600,
  inhibitor: 50,
  dragon: 25,
  grubs: 30,
  herald: 200,
  baron: 1525,
  elder: 1350,
};

const FARM_PER_MIN = 880;
const FARM_WEIGHT: Record<Role, number> = { top: 176, jungle: 149, mid: 195, adc: 210, support: 29 };
const GOLD_PER_CS: Record<Role, number> = { top: 21, jungle: 21.25, mid: 21, adc: 21, support: 28 };

export function teamGold(match: MatchResult, side: Side, t: number): number {
  const sec = Math.min(t, match.durationSec);
  const passive = sec > 110 ? ((sec - 110) / 10) * 20.4 * 5 : 0;
  const farm = sec > 65 ? ((sec - 65) / 60) * FARM_PER_MIN * (match.farmMult?.[side] ?? 1) : 0;
  let gold = 2500 + passive + farm;
  for (const e of match.events) {
    if (e.t <= sec && e.side === side) gold += EVENT_GOLD[e.kind] ?? 0;
  }
  return Math.round(gold);
}

/** 41230 -> "41.2k" */
export const formatGold = (g: number) => `${(g / 1000).toFixed(1)}k`;

export { clock as formatClock };

/** Where a team's gold came from. The parts add up to teamGold at the end of the game. */
export function goldBreakdown(match: MatchResult, side: Side) {
  let kills = 0;
  let structures = 0;
  let objectives = 0;
  for (const e of match.events) {
    if (e.side !== side) continue;
    const g = EVENT_GOLD[e.kind] ?? 0;
    if (e.kind === 'kill' || e.kind === 'firstblood') kills += g;
    else if (e.kind === 'tower' || e.kind === 'inhibitor') structures += g;
    else objectives += g;
  }
  const total = teamGold(match, side, match.durationSec);
  const passive = match.durationSec > 110 ? ((match.durationSec - 110) / 10) * 20.4 * 5 : 0;
  const start = Math.round(2500 + passive);
  return { start, farm: total - start - kills - structures - objectives, kills, structures, objectives, total };
}
