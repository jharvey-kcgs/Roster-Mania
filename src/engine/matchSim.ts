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
  | 'buff'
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

/** How long the timed buffs last, in game seconds. */
export const BUFF_SEC = { baron: 180, elder: 150, herald: 240 } as const;

/**
 * How much of the draft strength gap carries into the game. Objectives and gold snowball
 * a lead, so the raw gap is damped to keep the overall win rate near the draft's
 * win chance (tuned with scripts/simulate-game.ts).
 */
const GAP_DAMPING = 0.25;

const DRAKE_TYPES = [
  { name: 'Infernal', perk: '+3% AD and AP', soul: 'damage explosions' },
  { name: 'Mountain', perk: '+5% armor and MR', soul: 'a recharging shield' },
  { name: 'Ocean', perk: 'heals 2% missing health every 5s', soul: 'heal on damage' },
  { name: 'Cloud', perk: '+5% out-of-combat speed', soul: 'speed bursts on ultimates' },
  { name: 'Hextech', perk: '+5 ability haste and +5% attack speed', soul: 'chain lightning' },
  { name: 'Chemtech', perk: '+6% tenacity and heal/shield power', soul: '+13% damage and resists when low' },
] as const;

const clampN = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const logistic = (x: number) => 1 / (1 + Math.exp(-x));
const ELDER_TIMER = 2100;
const TOWERS_TO_WIN = 9;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Plays the game out. `strengthDiff` is blue's draft strength minus red's. The result
 * is not decided first: fights and objectives are drawn in time order, each leaning
 * towards whichever team is currently stronger (draft gap, buffs, gold lead). Void
 * Grubs, Herald, drakes, Baron and Elder add to that strength while they last, so a
 * team that gets ahead snowballs, and a team that is behind can use Baron or Elder for
 * a comeback chance. The game ends when one team takes its ninth tower.
 */
export function generateMatch(lineup: Lineup, strengthDiff: number, rng: Rng): MatchResult {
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
  const add = (t: number, kind: MatchEventKind, side: Side | null, text: string) => {
    events.push({ t, kind, side, text });
  };

  const fm = 1 + clampN(0.004 * strengthDiff, -0.06, 0.06);
  const farmMult: Record<Side, number> = { blue: fm, red: 2 - fm };
  const partial: MatchResult = { winner: 'blue', durationSec: Number.MAX_SAFE_INTEGER, events, lines, totals, farmMult };

  // Buff state per side.
  const grubs = { blue: 0, red: 0 };
  const drakes = { blue: 0, red: 0 };
  const heraldUntil = { blue: 0, red: 0 };
  const baronUntil = { blue: 0, red: 0 };
  const elderUntil = { blue: 0, red: 0 };

  const bonus = (s: Side, t: number) =>
    grubs[s] * 0.5 +
    Math.min(4, drakes[s]) * 0.6 +
    (drakes[s] >= 4 ? 1.5 : 0) +
    (t < heraldUntil[s] ? 1.5 : 0) +
    (t < baronUntil[s] ? 4 : 0) +
    (t < elderUntil[s] ? 5 : 0);
  /** Blue's current edge over red, in rating points. */
  const edge = (t: number) => {
    const goldLead = (teamGold(partial, 'blue', t) - teamGold(partial, 'red', t)) / 1000;
    return strengthDiff * GAP_DAMPING + bonus('blue', t) - bonus('red', t) + clampN(0.35 * goldLead, -3.5, 3.5);
  };
  const pick = (t: number, k: number): Side => (rng() < logistic(edge(t) / k) ? 'blue' : 'red');

  type Action = { t: number; run: (t: number) => void };
  const queue: Action[] = [];
  const at = (t: number, run: (t: number) => void) => queue.push({ t, run });

  let ended = false;
  let endT = Number.MAX_SAFE_INTEGER;
  let winner: Side = 'blue';
  const towerCount = { blue: 0, red: 0 };
  const inhibCount = { blue: 0, red: 0 };

  // Kills: a skirmish every 45 to 110 seconds from 2:30, won by whoever is stronger right now.
  const kill = (t: number) => {
    const killerSide = pick(t, 12);
    const victimSide = foeOf(killerSide);
    const first = totals.blue.kills + totals.red.kills === 0;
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
    give(killerSide, killer, first ? 400 : 300);
    if (helpers.length) helpers.forEach((r) => give(killerSide, r, 150 / helpers.length));
    else give(killerSide, killer, 150);
    add(
      t,
      first ? 'firstblood' : 'kill',
      killerSide,
      `${first ? 'FIRST BLOOD! ' : ''}${kl.handle} (${kl.champion}) takes down ${vl.handle} (${vl.champion})`,
    );
    at(t + randInt(45, 110, rng), kill);
  };

  // Towers from about 11:00. Eight lane towers plus the nexus pair end the game: first to nine.
  const towerStep = (t: number) => {
    if (ended) return;
    const s = pick(t, 10);
    towerCount[s]++;
    totals[s].towers++;
    add(t, 'tower', s, `${sideName(s)} destroys a tower (${towerCount[s]} of 11)`);
    const n = towerCount[s];
    if (n === 5 || n === 7 || n === TOWERS_TO_WIN) {
      const ti = t + randInt(15, 45, rng);
      inhibCount[s]++;
      add(ti, 'inhibitor', s, `${sideName(s)} breaks an inhibitor (${inhibCount[s]} of 3)`);
      at(ti + 300, (tt) => add(tt, 'spawn', null, `${sideName(foeOf(s))}'s inhibitor respawns`));
    }
    if (n >= TOWERS_TO_WIN) {
      ended = true;
      winner = s;
      endT = t + randInt(60, 100, rng);
      add(endT, 'nexus', s, `${sideName(s)} destroys the Nexus. Victory!`);
      return;
    }
    const gap = Math.round(randInt(60, 115, rng) * (1 - 0.25 * Math.min(1, Math.abs(edge(t)) / 8)));
    at(t + gap, towerStep);
  };

  // Void Grubs: three of them, taken one at a time, so a team can take 1, 2 or all 3.
  const grub = (t: number, n: number, last: Side) => {
    const s: Side = n > 1 && rng() < 0.6 ? last : pick(t, 10);
    grubs[s]++;
    add(t, 'grubs', s, `${sideName(s)} takes a Void Grub (${n} of 3): turret burn and Voidmites`);
    if (n < 3) at(t + randInt(10, 70, rng), (tt) => grub(tt, n + 1, s));
  };

  // Drakes: first at 5:00, then 5 minutes after each kill. A fourth drake brings the Elder.
  let elderSpawned = false;
  const elder = (spawnT: number) => {
    add(spawnT, 'spawn', null, 'Elder Dragon spawns');
    at(spawnT + randInt(40, 160, rng), (t) => {
      const s = pick(t, 9);
      elderUntil[s] = t + BUFF_SEC.elder;
      add(t, 'elder', s, `${sideName(s)} slays the Elder Dragon! Burn and execute below 20% health for ${mmss(BUFF_SEC.elder)}`);
      at(t + BUFF_SEC.elder, (tt) => add(tt, 'buff', s, `${sideName(s)}'s Elder Dragon buff fades`));
      at(t + 360, elder);
    });
  };
  const drake = (spawnT: number) => {
    if (elderSpawned || spawnT >= ELDER_TIMER) return;
    add(spawnT, 'spawn', null, 'Dragon spawns');
    at(spawnT + randInt(20, 150, rng), (t) => {
      if (elderSpawned) return;
      const s = pick(t, 10);
      const type = DRAKE_TYPES[Math.floor(rng() * DRAKE_TYPES.length)];
      drakes[s]++;
      totals[s].dragons++;
      add(t, 'dragon', s, `${sideName(s)} slays the ${type.name} Drake (${drakes[s]} total): ${type.perk}`);
      if (drakes[s] === 4) {
        add(t, 'buff', s, `${sideName(s)} claims the ${type.name} Dragon Soul: ${type.soul}`);
        elderSpawned = true;
        elder(t);
      } else {
        drake(t + 300);
      }
    });
  };

  // Rift Herald (15:00) and Baron (20:00, back every 6 minutes).
  const baron = (spawnT: number, first: boolean) => {
    add(spawnT, 'spawn', null, 'Baron Nashor spawns');
    at(spawnT + (first ? randInt(40, 500, rng) : randInt(40, 300, rng)), (t) => {
      const s = pick(t, 9);
      baronUntil[s] = t + BUFF_SEC.baron;
      totals[s].barons++;
      add(t, 'baron', s, `${sideName(s)} takes Baron Nashor! Hand of Baron: stronger fighters and minions for ${mmss(BUFF_SEC.baron)}`);
      at(t + BUFF_SEC.baron, (tt) => add(tt, 'buff', s, `${sideName(s)}'s Hand of Baron fades`));
      at(t + 360, (tt) => baron(tt, false));
    });
  };

  add(30, 'spawn', null, 'Minions spawn');
  at(150 + randInt(0, 60, rng), kill);
  at(660 + randInt(0, 120, rng), towerStep);
  at(300, drake);
  at(ELDER_TIMER, (t) => {
    if (!elderSpawned) {
      elderSpawned = true;
      elder(t);
    }
  });
  at(480, (t) => {
    add(t, 'spawn', null, 'Void Grubs spawn');
    at(t + randInt(40, 200, rng), (tt) => grub(tt, 1, 'blue'));
  });
  at(900, (t) => {
    add(t, 'spawn', null, 'Rift Herald spawns');
    at(t + randInt(30, 240, rng), (tt) => {
      const s = pick(tt, 10);
      heraldUntil[s] = tt + BUFF_SEC.herald;
      add(tt, 'herald', s, `${sideName(s)} takes the Rift Herald: it will crash into a turret`);
    });
  });
  at(1200, (t) => baron(t, true));
  // Safety net: a game that somehow drags past 50 minutes goes to the team with more towers.
  at(3000, (t) => {
    if (ended) return;
    ended = true;
    winner = towerCount.blue === towerCount.red ? (edge(t) >= 0 ? 'blue' : 'red') : towerCount.blue > towerCount.red ? 'blue' : 'red';
    endT = t + 60;
    add(endT, 'nexus', winner, `${sideName(winner)} destroys the Nexus. Victory!`);
  });

  for (let guard = 0; guard < 4000 && queue.length; guard++) {
    queue.sort((a, b) => a.t - b.t);
    const next = queue.shift() as Action;
    if (next.t > endT) break;
    next.run(next.t);
  }

  const durationSec = endT;
  const keep = events.filter((e) => e.t <= durationSec);
  events.length = 0;
  events.push(...keep);
  events.sort((a, b) => a.t - b.t || (a.kind === 'nexus' ? 1 : 0) - (b.kind === 'nexus' ? 1 : 0));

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
