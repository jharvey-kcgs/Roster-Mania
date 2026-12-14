import { comfort, draftEffect } from '@/engine/champComfort';
import { SYNERGY_MAX } from '@/engine/ratings';
import { randInt, shuffle, weightedPick, type Rng } from '@/engine/rng';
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
  | 'ace'
  | 'nexus';

export type DrakeKind = 'infernal' | 'mountain' | 'ocean' | 'cloud' | 'hextech' | 'chemtech';

export type MatchEvent = {
  /** Seconds into the game. */
  t: number;
  kind: MatchEventKind;
  side: Side | null; // the side that gained the point; null for neutral spawn events
  text: string;
  /** For drake events: which drake it was. */
  drake?: DrakeKind;
  /** The role credited with the objective, tower or inhibitor. */
  by?: Role;
  /** Kills only: who got the kill, who died and who assisted (used by the map). */
  killer?: Role;
  victim?: Role;
  helpers?: Role[];
  /** Tower events only: which of the foe's towers fell. Tier 1 is outer, 2 inner, 3 the inhibitor turret; nexus tiers are 1 and 2. */
  lane?: 'top' | 'mid' | 'bot' | 'nexus';
  tier?: number;
  /** Kills only: where the fight happened (a lane, or the pit of the objective being fought over). */
  loc?: MatchLoc;
  /** Kills: 2 to 5 for a double to penta kill. */
  multi?: number;
  /** Baron and Elder only: the champions that got the buff. It falls off a champion who dies. */
  holders?: Role[];
  /** Everyone from the winning side and from the losing side who was in the fight or at the objective (for the map). */
  crew?: Role[];
  foes?: Role[];
};

export type MatchLoc = 'top' | 'mid' | 'bot' | 'baron' | 'dragon' | 'herald' | 'grubs' | 'elder';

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

const clock = (t: number) => {
  const sec = Math.floor(t);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};
const sideName = (s: Side) => (s === 'blue' ? 'Blue' : 'Red');
const foeOf = (s: Side): Side => (s === 'blue' ? 'red' : 'blue');

/** How long the timed buffs last, in game seconds. */
export const BUFF_SEC = { baron: 180, elder: 150, herald: 240 } as const;

/**
 * How much of the draft strength gap carries into the game. Objectives and gold snowball
 * a lead, so the raw gap is damped to keep the overall win rate near the draft's
 * win chance (tuned with scripts/simulate-game.ts).
 */
const GAP_DAMPING = 0.46;
// How sharply each decision follows the current edge (smaller = the team ahead gets it more often). Calibrated against
// Worlds win rates by gold lead, first tower, first Baron, Soul, Elder and first inhibitor (scripts/calibrate-game.ts).

const K_TOWER = 6.5;
const K_GRUB = 10;
const K_DRAKE = 8;
const K_HERALD = 6;
const K_BARON = 5;
const K_ELDER = 5;
const GOLDW = 0.2;
/** Gold lead counts for more early (2.2x at the start) and less late (0.45x), because the same lead is a bigger share of the total. */
const GOLD_REF = 1500;
const GOLD_MINF = 0.45;
/** Edge per tower of lead (capped at 6) and per enemy inhibitor currently down: structure leads snowball. */
const STRUCT_W = 0.3;
const INHIB_W = 1.5;

const DRAKE_KINDS: DrakeKind[] = ['infernal', 'mountain', 'ocean', 'cloud', 'hextech', 'chemtech'];
const cap = (k: string) => k[0].toUpperCase() + k.slice(1);

/** Who is most likely to get the credit for each kind of objective (role weights). */
const CREDIT_WEIGHT: Record<'grubs' | 'herald' | 'dragon' | 'baron' | 'elder' | 'tower' | 'inhibitor' | 'nexus', Record<Role, number>> = {
  grubs: { top: 10, jungle: 70, mid: 12, adc: 3, support: 5 },
  herald: { top: 15, jungle: 62, mid: 11, adc: 5, support: 7 },
  dragon: { top: 6, jungle: 58, mid: 8, adc: 18, support: 10 },
  baron: { top: 12, jungle: 46, mid: 14, adc: 18, support: 10 },
  elder: { top: 10, jungle: 38, mid: 14, adc: 26, support: 12 },
  tower: { top: 24, jungle: 14, mid: 26, adc: 26, support: 10 },
  inhibitor: { top: 22, jungle: 14, mid: 26, adc: 28, support: 10 },
  nexus: { top: 14, jungle: 12, mid: 26, adc: 36, support: 12 },
};

/** Who can plausibly be where: a kill, tower or objective is credited to roles that are actually there. */
const AFFINITY: Record<MatchLoc, Record<Role, number>> = {
  top: { top: 1, jungle: 0.6, mid: 0.35, adc: 0.12, support: 0.16 },
  mid: { top: 0.3, jungle: 0.6, mid: 1, adc: 0.3, support: 0.28 },
  bot: { top: 0.12, jungle: 0.6, mid: 0.3, adc: 1, support: 0.85 },
  dragon: { top: 0.3, jungle: 0.9, mid: 0.6, adc: 0.9, support: 0.75 },
  baron: { top: 0.6, jungle: 0.9, mid: 0.6, adc: 0.7, support: 0.5 },
  herald: { top: 0.7, jungle: 0.9, mid: 0.55, adc: 0.3, support: 0.4 },
  grubs: { top: 0.7, jungle: 0.9, mid: 0.55, adc: 0.3, support: 0.4 },
  elder: { top: 0.3, jungle: 0.9, mid: 0.5, adc: 0.9, support: 0.7 },
};
/** Multi-kill and ACE tuning (chance weights by fight size 1 to 5); tuned by simulation, never forced. */
const PREFER_BONUS = 0.2;
const MAJOR_FIGHT_CHANCE = 0.18;
const FIGHT_SMALL = [0, 0.62, 0.26, 0.09, 0.025, 0.005];
const FIGHT_BIG = [0, 0.25, 0.33, 0.22, 0.12, 0.08];
const FIGHT_MAJOR = [0, 0.04, 0.1, 0.18, 0.26, 0.42];
const FIGHT_CHANCE: Partial<Record<MatchLoc, number>> = { grubs: 0.2, dragon: 0.45, baron: 0.8, elder: 0.8, herald: 0.35 };

/** How long a dead champion stays down (game seconds). The map uses the same number. */
const RESPAWN_POINTS: [number, number][] = [[0, 10], [300, 18], [600, 28], [900, 36], [1200, 43], [1800, 56], [2400, 66], [2700, 70]];
export const respawnSec = (t: number) => {
  if (t >= RESPAWN_POINTS[RESPAWN_POINTS.length - 1][0]) return RESPAWN_POINTS[RESPAWN_POINTS.length - 1][1];
  for (let i = 1; i < RESPAWN_POINTS.length; i++) {
    const [t1, v1] = RESPAWN_POINTS[i];
    if (t <= t1) {
      const [t0, v0] = RESPAWN_POINTS[i - 1];
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return 70;
};
/** Game seconds a champion needs to cross the map at the viewer's pace (45 s up to 30-minute games, longer after). */
const crossingSec = (t: number) => Math.max(45, t / 40);

const clampN = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const logistic = (x: number) => 1 / (1 + Math.exp(-x));
const ELDER_TIMER = 2100;
const TEMPO_FAST_P = 0.2;
const TEMPO_SLOW_P = 0.31;
const TEMPO_SCALE = 1.0;
const NEED = 4.6;
/** Chance a team with an inhibitor down keeps taking towers instead of going for the Nexus (see towerStep). */
const GREED_BASE = 0.8;
const GREED_DEAD = 0.05;
const GREED_BUFF = 0.05;
const GREED_DECAY = 0.65;
const TOWER_GAP_MIN = 82;
const TOWER_GAP_MAX = 160;

/**
 * Plays the game out. `strengthDiff` is blue's draft strength minus red's. The result
 * is not decided first: fights and objectives are drawn in time order, each leaning
 * towards whichever team is currently stronger (draft gap, buffs, gold lead). Void
 * Grubs, Herald, drakes, Baron and Elder add to that strength while they last, so a
 * team that gets ahead snowballs, and a team that is behind can use Baron or Elder for
 * a comeback chance. The game ends when a team destroys the Nexus, which needs both nexus turrets down, which need an inhibitor turret down plus a tower in a second lane (6 to 11 towers).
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
  const add = (t: number, kind: MatchEventKind, side: Side | null, text: string, extra?: { drake?: DrakeKind; by?: Role; killer?: Role; victim?: Role; helpers?: Role[]; lane?: MatchEvent['lane']; tier?: number; loc?: MatchLoc; multi?: number; crew?: Role[]; foes?: Role[]; holders?: Role[] }) => {
    events.push({ t, kind, side, text, ...extra });
  };
  /** Picks the player credited with an objective and returns the role plus "Handle (Champion)". */
  // Who is dead when: a champion that is down cannot kill, assist, take a tower or an objective.
  const deaths: { side: Side; role: Role; from: number; to: number }[] = [];
  const alive = (side: Side, role: Role, t: number) => !deaths.some((d) => d.side === side && d.role === role && t >= d.from && t < d.to);
  // Where each player was last involved, so nobody is credited at opposite ends of the map seconds apart.
  const seen: { side: Side; role: Role; t: number; place: string }[] = [];
  const busy = (side: Side, role: Role, t: number, place: string) => seen.some((x) => x.side === side && x.role === role && Math.abs(x.t - t) < 50 && x.place !== place);
  const mark = (side: Side, role: Role, t: number, place: string) => seen.push({ side, role, t, place });
  const credit = (kind: keyof typeof CREDIT_WEIGHT, side: Side, loc: MatchLoc | undefined, t: number, allowed?: Role[]) => {
    const place = loc ?? 'base';
    const w = (r: Role) => CREDIT_WEIGHT[kind][r] * (loc ? AFFINITY[loc][r] : 1) * ratingOf(side, r) * (busy(side, r, t, place) ? 0.08 : 1);
    const okRole = (r: Role) => alive(side, r, t) && (!allowed?.length || allowed.includes(r));
    const living = ROLES.filter((r) => alive(side, r, t));
    const anyAllowed = ROLES.some(okRole);
    const role = weightedPick(ROLES, (r) => (anyAllowed ? (okRole(r) ? w(r) : 0) : living.includes(r) ? w(r) : 0), rng);
    mark(side, role, t, place);
    const l = lineOf(side, role);
    const name = (r: Role) => `${lineOf(side, r).handle} (${lineOf(side, r).champion})`;
    // The log may credit the support, but on the map a support is never alone at a tower, inhibitor or objective: a living teammate who could be there comes with them (event `crew`).
    if (role === 'support' && kind !== 'nexus') {
      const pool = (allowed?.length ? allowed : ROLES).filter((r) => r !== 'support' && alive(side, r, t));
      const cands = pool.length ? pool : ROLES.filter((r) => r !== 'support' && alive(side, r, t));
      if (cands.length) {
        const partner = weightedPick(cands, (r) => CREDIT_WEIGHT[kind][r] * (loc ? AFFINITY[loc][r] : 1) * ratingOf(side, r), rng);
        mark(side, partner, t, place);
        return { role, who: name(role), partner };
      }
    }
    return { role, who: name(role), partner: undefined as Role | undefined };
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

  // Baron and Elder buffs belong to the champions that were alive when it was taken; a champion who dies loses it for good.
  const buffHold: Record<'baron' | 'elder', Record<Side, { t0: number; roles: Role[] } | null>> = { baron: { blue: null, red: null }, elder: { blue: null, red: null } };
  const holdShare = (s: Side, kind: 'baron' | 'elder', t: number) => {
    const h = buffHold[kind][s];
    if (!h) return 0;
    return h.roles.filter((r) => !deaths.some((d) => d.side === s && d.role === r && d.from > h.t0 && d.from <= t)).length / 5;
  };
  const bonus = (s: Side, t: number) =>
    grubs[s] * 0.5 +
    Math.min(4, drakes[s]) * 0.6 +
    (drakes[s] >= 4 ? 1.5 : 0) +
    (t < heraldUntil[s] ? 1.5 : 0) +
    (t < baronUntil[s] ? 4 * holdShare(s, 'baron', t) : 0) +
    (t < elderUntil[s] ? 5 * holdShare(s, 'elder', t) : 0);
  /** Blue's current edge over red, in rating points. */
  const edge = (t: number) => {
    const goldLead = (teamGold(partial, 'blue', t) - teamGold(partial, 'red', t)) / 1000;
    const downNow = (x: Side) => inhibBack[x].filter((b) => b > t).length;
    const structure = STRUCT_W * clampN(towerCount.blue - towerCount.red, -6, 6) + INHIB_W * (downNow('red') - downNow('blue'));
    return strengthDiff * GAP_DAMPING + bonus('blue', t) - bonus('red', t) + clampN(GOLDW * clampN(GOLD_REF / Math.max(t, 1), GOLD_MINF, 2.2) * goldLead, -4, 4) + structure;
  };
  const pick = (t: number, k: number): Side => (rng() < logistic(edge(t) / k) ? 'blue' : 'red');
  /** Like pick, but a team with nobody alive (or only its support) cannot take anything: the other side does. */
  const pickLive = (t: number, k: number): Side => {
    const s = pick(t, k);
    return ROLES.some((r) => r !== 'support' && alive(s, r, t)) ? s : foeOf(s);
  };

  type Action = { t: number; run: (t: number) => void };
  const queue: Action[] = [];
  const at = (t: number, run: (t: number) => void) => queue.push({ t, run });
  // Objectives that have spawned and not been taken yet. A team that wins a fight can take one at once (see aceFollow).
  const pending: Record<string, ((t: number, forced?: Side) => void) | undefined> = {};
  const armed = (key: string, tAt: number, body: (t: number, forced?: Side) => void) => {
    let live = true;
    const fire = (t: number, forced?: Side) => {
      if (!live) return;
      live = false;
      if (pending[key] === fire) pending[key] = undefined;
      body(t, forced);
    };
    pending[key] = fire;
    at(tAt, (t) => fire(t));
  };
  // Baron and Elder are all-in: the taker commits all five for BIG_LEAD seconds before and a little after, and the
  // other side either contests at the pit (all five) or splits off for a tower or a Dragon. While a side is committed
  // it takes nothing else and fights nowhere else, so a team is never split between two places.
  const BIG_LEAD = 70;
  const bigWin: { side: Side; from: number; to: number }[] = [];
  const bigUntil = (side: Side, t: number) => Math.max(0, ...bigWin.filter((w) => w.side === side && t >= w.from && t <= w.to).map((w) => w.to));
  const inBig = (side: Side, t: number) => bigUntil(side, t) > 0;

  let ended = false;
  let endT = Number.MAX_SAFE_INTEGER;
  let winner: Side = 'blue';
  const towerCount = { blue: 0, red: 0 };
  const inhibCount = { blue: 0, red: 0 };
  const inhibBack: Record<Side, number[]> = { blue: [], red: [] }; // when each inhibitor s has broken comes back

  // Kills: a skirmish every 45 to 110 seconds from 2:30, won by whoever is stronger right now. Each one
  // happens somewhere (a lane, or an objective pit) and only roles that could be there are in it.
  // Multi-kills: the same champion killing again within 14 seconds, without dying in between.
  const streaks: Record<string, { t: number; n: number }> = {};
  const MULTI_TEXT = ['', '', 'DOUBLE KILL! ', 'TRIPLE KILL! ', 'QUADRA KILL! ', 'PENTA KILL! '];
  const doKill = (t: number, killerSide: Side, loc: MatchLoc, win?: Role[], lose?: Role[], prefer?: Role) => {
    const victimSide = foeOf(killerSide);
    const first = totals.blue.kills + totals.red.kills === 0;
    const aff = AFFINITY[loc];
    const inWin = (r: Role) => !win?.length || win.includes(r);
    const inLose = (r: Role) => !lose?.length || lose.includes(r);
    const killer = weightedPick(
      ROLES,
      (r) => (alive(killerSide, r, t) && inWin(r) ? KILL_WEIGHT[r] * aff[r] * ratingOf(killerSide, r) * (busy(killerSide, r, t, loc) ? 0.08 : 1) * (r === prefer ? PREFER_BONUS : 1) : 0),
      rng,
    );
    // A fight back-dates its kills, so someone already credited with something later (inside their respawn) cannot die here.
    const claimed = (r: Role) => seen.some((x) => x.side === victimSide && x.role === r && x.t > t && x.t < t + respawnSec(t));
    const strict = ROLES.some((r) => alive(victimSide, r, t) && inLose(r) && !claimed(r));
    const victim = weightedPick(
      ROLES,
      (r) => (alive(victimSide, r, t) && inLose(r) && (!strict || !claimed(r)) ? ((DEATH_WEIGHT[r] * aff[r]) / ratingOf(victimSide, r)) * (busy(victimSide, r, t, loc) ? 0.08 : 1) : 0),
      rng,
    );
    const key = `${killerSide}-${killer}`;
    const last = streaks[key];
    const diedSince = last ? deaths.some((d) => d.side === killerSide && d.role === killer && d.from > last.t && d.from <= t) : false;
    const n = last && t >= last.t && t - last.t <= 10 && !diedSince ? last.n + 1 : 1;
    streaks[key] = { t, n };
    deaths.push({ side: victimSide, role: victim, from: t, to: t + respawnSec(t) });
    mark(killerSide, killer, t, loc);
    mark(victimSide, victim, t, loc);
    const kl = lineOf(killerSide, killer);
    const vl = lineOf(victimSide, victim);
    kl.kills++;
    vl.deaths++;
    totals[killerSide].kills++;
    const helpers = ROLES.filter((r) => r !== killer && alive(killerSide, r, t) && inWin(r) && !busy(killerSide, r, t, loc) && rng() < 0.55 * ASSIST_WEIGHT[r] * Math.min(1, aff[r] * 1.3) * (win?.length ? 1.6 : 1));
    // A support who gets a kill is never alone on the map: a living teammate in the fight gets the assist.
    if (killer === 'support' && !helpers.some((r) => r !== 'support')) {
      const cands = ROLES.filter((r) => r !== 'support' && alive(killerSide, r, t) && inWin(r));
      const pool = cands.length ? cands : ROLES.filter((r) => r !== 'support' && alive(killerSide, r, t));
      if (pool.length) helpers.push(weightedPick(pool, (r) => aff[r] * (busy(killerSide, r, t, loc) ? 0.15 : 1), rng));
    }
    helpers.forEach((r) => {
      lineOf(killerSide, r).assists++;
      mark(killerSide, r, t, loc);
    });
    // 300 to the killer (+100 first blood) and a 150 assist pool split among helpers.
    give(killerSide, killer, first ? 400 : 300);
    if (helpers.length) helpers.forEach((r) => give(killerSide, r, 150 / helpers.length));
    else give(killerSide, killer, 150);
    add(
      t,
      first ? 'firstblood' : 'kill',
      killerSide,
      `${first ? 'FIRST BLOOD! ' : ''}${MULTI_TEXT[Math.min(5, n)]}${kl.handle} (${kl.champion}) takes down ${vl.handle} (${vl.champion})`,
      { killer, victim, helpers, loc, ...(n >= 2 ? { multi: Math.min(5, n) } : {}), ...(win?.length ? { crew: win } : {}), ...(lose?.length ? { foes: lose } : {}) },
    );
    return { killer, victim };
  };
  /** Picks `n` roles of a side, leaning on who belongs at that place, skipping the dead. */
  const pickRoles = (side: Side, loc: MatchLoc, n: number, t: number): Role[] => {
    const pool = ROLES.filter((r) => alive(side, r, t));
    const out: Role[] = [];
    const left = pool.length ? [...pool] : [...ROLES];
    while (out.length < n && left.length) {
      const r = weightedPick(left, (x) => AFFINITY[loc][x] * (busy(side, x, t, loc) ? 0.15 : 1), rng);
      out.push(r);
      left.splice(left.indexOf(r), 1);
    }
    return out;
  };
  /** A side can only score kills while somebody besides its support is alive (the support is never alone on the map). */
  const hasMate = (side: Side, t: number) => ROLES.some((r) => r !== 'support' && alive(side, r, t));
  /** A team fight: kills come a few seconds apart ending at `tEnd`, and a champion on a roll keeps killing. */
  const teamFight = (tEnd: number, winSide: Side, loc: MatchLoc, win: Role[], lose: Role[], n: number) => {
    const times: number[] = [];
    let tk = tEnd;
    for (let i = 0; i < n; i++) {
      times.unshift(tk);
      tk -= randInt(2, 5, rng);
    }
    let prefer: Role | undefined;
    let deadFoes = 0;
    times.forEach((tt) => {
      if (!lose.some((r) => alive(foeOf(winSide), r, tt)) || !hasMate(winSide, tt)) return;
      const r = doKill(tt, winSide, loc, win, lose, prefer);
      prefer = r.killer;
      deadFoes++;
    });
    if (deadFoes >= 5 && lose.length >= 5) {
      add(tEnd + 1, 'ace', winSide, `ACE! ${sideName(winSide)} wipes out ${sideName(foeOf(winSide))}`, { loc });
      aceFollow(winSide, tEnd + 1);
    }
  };
  const fightSize = (maxN: number, big: boolean, major = false) => {
    const w = major ? FIGHT_MAJOR : big ? FIGHT_BIG : FIGHT_SMALL;
    return Math.min(maxN, weightedPick([1, 2, 3, 4, 5], (k) => w[k], rng));
  };
  const kill = (t: number) => {
    if (ended) return; // once the Nexus is as good as gone, the losers get no more fights or objectives
    const loc: MatchLoc = weightedPick(['top', 'mid', 'bot'] as MatchLoc[], (l) => (l === 'bot' ? 1.3 : 1), rng);
    let winSide = pick(t, 12);
    if (!hasMate(winSide, t) && hasMate(foeOf(winSide), t)) winSide = foeOf(winSide);
    // A team committed to Baron or Elder (or the team contesting it) fights nowhere else.
    if (inBig(winSide, t) || inBig(foeOf(winSide), t)) {
      at(Math.max(bigUntil(winSide, t), bigUntil(foeOf(winSide), t)) + randInt(10, 60, rng), kill);
      return;
    }
    // From the mid game on, more of the skirmishes are real fights (several champions, several kills).
    if (t > 780 && rng() < MAJOR_FIGHT_CHANCE) {
      // A decisive 5v5: whoever is ahead usually wins it, and sometimes it ends in a wipe (an ACE).
      const win = pickRoles(winSide, loc, 5, t);
      const lose = pickRoles(foeOf(winSide), loc, 5, t);
      teamFight(t, winSide, loc, win, lose, fightSize(lose.length, true, true));
    } else if (rng() < 0.08 + 0.14 * Math.min(1, t / 1800)) {
      const win = pickRoles(winSide, loc, 2 + (rng() < 0.45 ? 1 : 0) + (t > 900 && rng() < 0.3 ? 1 : 0), t);
      const lose = pickRoles(foeOf(winSide), loc, win.length, t);
      teamFight(t, winSide, loc, win, lose, fightSize(lose.length, false));
    } else if (hasMate(winSide, t)) doKill(t, winSide, loc);
    at(t + randInt(85, 200, rng), kill);
  };
  /**
   * Who is at an objective, and the fight over it. Void Grubs and the Herald can be taken by one champion,
   * a dragon needs two, Baron and Elder are full team affairs; a contest brings more champions from both sides.
   * Returns the champions on the taking side (the one credited is picked from them).
   */
  const objectivePresence = (t: number, taker: Side, loc: MatchLoc, mode: 'auto' | 'calm' | 'fight' = 'auto'): { crew: Role[]; foes: Role[] } => {
    const foe = foeOf(taker);
    // Risk: the side that is behind avoids fights it does not need; the side that is ahead takes them.
    const foeEdge = (foe === 'blue' ? 1 : -1) * edge(t);
    const fight = mode === 'fight' || (mode === 'auto' && rng() < (FIGHT_CHANCE[loc] ?? 0) * clampN(1 + 0.12 * foeEdge, 0.25, 1.4));
    if (!fight && mode === 'auto' && foeEdge < -1.5 && (loc === 'dragon' || loc === 'herald') && rng() < 0.3) {
      // The side that is behind lets it go and takes safe gold instead.
      at(t + randInt(15, 45, rng), (tt) => towerStep(tt, foe));
    }
    const big = loc === 'baron' || loc === 'elder';
    let crewN = big ? 5 : loc === 'dragon' ? 2 + (rng() < 0.25 ? 1 : 0) : 1;
    let foeN = 0;
    if (fight) {
      crewN = big ? 5 : loc === 'dragon' ? 3 + randInt(0, 2, rng) : 2 + (rng() < 0.4 ? 1 : 0);
      foeN = big ? 5 : loc === 'dragon' ? 2 + randInt(0, 3, rng) : 1 + randInt(0, 2, rng);
    }
    const crew = pickRoles(taker, loc, crewN, t);
    const foes = fight ? pickRoles(foe, loc, foeN, t) : [];
    if (fight) {
      const winSide = rng() < clampN(0.78 - 0.04 * foeEdge, 0.45, 0.93) ? taker : foe;
      const win = winSide === taker ? crew : foes;
      let lose = winSide === taker ? foes : crew;
      // Even when the other side wins the fight, one of the crew gets away to take the objective.
      if (winSide !== taker && lose.length > 1) lose = lose.filter((_, i) => i !== Math.floor(rng() * lose.length));
      else if (winSide !== taker) lose = [];
      teamFight(t - randInt(2, 6, rng), winSide, loc, win, lose, fightSize(lose.length, big || loc === 'dragon', big));
    }
    lastObjective = Math.max(lastObjective, t);
    crew.forEach((r) => mark(taker, r, t, loc));
    foes.forEach((r) => mark(foe, r, t, loc));
    return { crew, foes };
  };

  // Towers from about 11:00. Each lane has an outer, inner and inhibitor turret (tier 1 to 3);
  // the two nexus turrets can only be hit once an inhibitor turret is down, and the Nexus
  // only once both nexus turrets are. The fastest win is 6 towers; the most is 11.
  const LANE_IDS = ['top', 'mid', 'bot'] as const;
  const laneDown: Record<Side, Record<(typeof LANE_IDS)[number], number>> = {
    blue: { top: 0, mid: 0, bot: 0 },
    red: { top: 0, mid: 0, bot: 0 },
  };
  const nexusDown = { blue: 0, red: 0 };
  const extraPush = { blue: 0, red: 0 }; // towers taken after the base was open, before going for the Nexus
  let lastObjective = -999;
  // Game pace: about 15% of games are quick (20 to 29 min), 70% standard (30 to 40) and 15% long (41 to 50).
  // Each game draws a length it is heading for; the tower pushes speed up or slow down to match, and the
  // fights decide who wins on the way, so the real length still varies around it.
  const lenRoll = rng();
  const headingMin = (lenRoll < TEMPO_FAST_P ? 23 + rng() * 5 : lenRoll > 1 - TEMPO_SLOW_P ? 42 + rng() * 5 : 32 + rng() * 6) * TEMPO_SCALE;
    const towerStep = (t: number, forced?: Side) => {
    if (ended) return;
    // A team that has just taken an objective is not instantly at a turret across the map.
    if (!forced && t - lastObjective < 40) {
      at(lastObjective + 40 + randInt(0, 15, rng), towerStep);
      return;
    }
    // Objectives come first: while Baron or Elder is up, and while a Dragon, Herald or Grubs is up, pushes mostly wait.
    if (!forced && (pending['baron'] || pending['elder'] ? rng() < 0.7 : (pending['dragon'] || pending['herald'] || pending['grubs']) && rng() < 0.35)) {
      at(t + randInt(20, 50, rng), towerStep);
      return;
    }
    let s = forced ?? pick(t, K_TOWER);
    const livingOf = (x: Side) => ROLES.filter((r) => alive(x, r, t)).length;
    if (forced) {
      // A push the team chose (after an ACE or with a Baron or Elder buff): only with a real group, and never while committed to Baron or Elder.
      if (livingOf(s) < 3 || !hasMate(s, t) || inBig(s, t)) return;
    } else if (inBig(s, t)) {
      // Committed to Baron or Elder: the other side, if it is free, pushes a tower; otherwise the push waits.
      if (!inBig(foeOf(s), t) && livingOf(foeOf(s)) >= 2) s = foeOf(s);
      else {
        at(bigUntil(s, t) + randInt(5, 25, rng), towerStep);
        return;
      }
    }
    if (!forced && livingOf(s) < 2) {
      if (livingOf(foeOf(s)) >= 2) s = foeOf(s);
      else {
        at(t + 12, towerStep);
        return;
      }
    }
    const open = LANE_IDS.filter((l) => laneDown[s][l] < 3);
    // The nexus turrets open up once a lane's inhibitor turret is down and a second lane has been hit too.
    const inhibUp = LANE_IDS.some((l) => laneDown[s][l] === 3) && LANE_IDS.filter((l) => laneDown[s][l] > 0).length >= 2;
    let lane: 'top' | 'mid' | 'bot' | 'nexus';
    let tier: number;
    // With an inhibitor down a team can end it now or keep taking towers (a second lane, a second inhibitor: gold
    // and super minions) while it has the time and the numbers: enemies dead, a Baron or Elder buff, a lead.
    const sideEdge = (s === 'blue' ? 1 : -1) * edge(t);
    const greed =
      nexusDown[s] > 0
        ? 0.1
        : clampN(GREED_BASE + GREED_DEAD * (5 - livingOf(foeOf(s))) + (t < baronUntil[s] || t < elderUntil[s] ? GREED_BUFF : 0) + 0.03 * sideEdge, 0, 0.9) * GREED_DECAY ** extraPush[s];
    if (inhibUp && nexusDown[s] < 2 && (rng() >= greed || !open.length)) {
      lane = 'nexus';
      tier = ++nexusDown[s];
    } else {
      if (inhibUp) extraPush[s]++;
      // Keep pushing the lane that is already furthest along, most of the time.
      const l = weightedPick(open as unknown as string[], (x) => 0.6 + laneDown[s][x as 'top'] ** 2 * 2.2, rng) as 'top' | 'mid' | 'bot';
      lane = l;
      tier = ++laneDown[s][l];
    }
    towerCount[s]++;
    totals[s].towers++;
    const tc = credit('tower', s, lane === 'nexus' ? undefined : lane, t);
    add(t, 'tower', s, `${tc.who} destroys a tower (${towerCount[s]} of 11)`, { by: tc.role, lane, tier, ...(tc.partner ? { crew: [tc.partner] } : {}) });
    if (lane !== 'nexus' && tier === 3) {
      const ti = t + randInt(15, 45, rng);
      // The count is how many of the victim's inhibitors are down right now: one that has respawned no longer counts.
      inhibBack[s] = inhibBack[s].filter((b) => b > ti);
      inhibBack[s].push(ti + 300);
      inhibCount[s] = inhibBack[s].length;
      const ic = credit('inhibitor', s, lane as MatchLoc, ti);
      add(ti, 'inhibitor', s, `${ic.who} breaks an inhibitor (${inhibCount[s]} of 3 down)`, { by: ic.role, ...(ic.partner ? { crew: [ic.partner] } : {}) });
      at(ti + 300, (tt) => add(tt, 'spawn', null, `${sideName(foeOf(s))}'s inhibitor respawns`));
    }
    if (nexusDown[s] >= 2) {
      ended = true;
      winner = s;
      // The team has to walk in: never sooner than a map crossing after its last fight or objective.
      endT = Math.max(t + randInt(40, 80, rng), lastObjective + Math.round(1.2 * crossingSec(t)));
      const nc = credit('nexus', s, undefined, endT);
      add(endT, 'nexus', s, `${nc.who} destroys the Nexus. Victory!`, { by: nc.role });
      return;
    }
    const stepsLeft = Math.max(1, (NEED - Math.max(towerCount.blue, towerCount.red)) / 0.65);
    const wanted = (headingMin * 60 - t - 50) / stepsLeft;
    const gap = Math.round(clampN(wanted, 45, 260) * (0.8 + rng() * 0.4) * (1 - 0.2 * Math.min(1, Math.abs(edge(t)) / 8)));
    if (!forced) at(t + gap, towerStep);
  };

  // With a Baron or Elder buff the team pushes: towers (and then inhibitors) with the empowered minions, while enough
  // of the buffed champions are still alive (the buff falls off a champion who dies).
  const buffPush = (s: Side, t0: number, len: number, kind: 'baron' | 'elder') => {
    let pushes = 0;
    const go = (t: number) => {
      if (ended || pushes >= 2 || t >= t0 + len || holdShare(s, kind, t) < 0.4) return;
      pushes++;
      towerStep(t, s);
      at(t + randInt(45, 70, rng), go);
    };
    at(t0 + randInt(30, 45, rng), go);
  };
  // After an ACE the other team is dead for a respawn: the winners take an objective that is up (Baron, Elder, Dragon,
  // Herald, Grubs), otherwise a tower or two. If neither fits, the map has them recall.
  const aceFollow = (side: Side, tA: number) => {
    if (ended || ROLES.filter((r) => alive(side, r, tA)).length < 3 || !hasMate(side, tA)) return;
    const tGo = tA + randInt(10, 22, rng);
    for (const key of ['elder', 'baron', 'herald', 'grubs', 'dragon']) {
      const f = pending[key];
      if (f) {
        f(tGo, side);
        return;
      }
    }
    if (rng() < 0.75) {
      towerStep(tGo, side);
      if (respawnSec(tA) > 40 && rng() < 0.5) at(tGo + randInt(20, 30, rng), (tt) => towerStep(tt, side));
    }
  };

  /** Who takes a small objective now: not a side committed to Baron or Elder. Returns undefined when both are committed (wait). */
  const freeTaker = (s: Side, t: number): Side | undefined => {
    if (!inBig(s, t)) return s;
    const o = foeOf(s);
    return !inBig(o, t) && hasMate(o, t) ? o : undefined;
  };
  const objMode = (s: Side, t: number, forced?: Side): 'auto' | 'calm' => (forced !== undefined || inBig(foeOf(s), t) ? 'calm' : 'auto');

  // Priority ladder: Elder, Baron, Soul Dragon, Grubs/Herald, Dragon. When a smaller objective is about to be taken
  // while a bigger one is up, the team goes for the bigger one now and comes back to the small one afterwards.
  const soulPoint = () => drakes.blue === 3 || drakes.red === 3;
  const RANK: Record<string, number> = { elder: 5, baron: 4, grubs: 3, herald: 3, dragon: 2 };
  const rankOf = (key: string) => (key === 'dragon' && soulPoint() ? 3.5 : RANK[key]);
  /** If something outranks `key` and is up, start it now and return the delay before `key` is retried; otherwise undefined. */
  const outranked = (key: string, t: number, forced?: Side): number | undefined => {
    if (forced !== undefined) return undefined;
    let best: string | undefined;
    for (const k of Object.keys(pending)) if (pending[k] && rankOf(k) > rankOf(key) && (!best || rankOf(k) > rankOf(best))) best = k;
    if (!best) return undefined;
    const f = pending[best]!;
    f(t);
    return (best === 'baron' || best === 'elder' ? BIG_LEAD + 40 : 20) + randInt(5, 40, rng);
  };

  // Void Grubs: three of them, taken one at a time, so a team can take 1, 2 or all 3.
  const grub = (t: number, n: number, last: Side, forced?: Side) => {
    if (ended) return;
    const wait = outranked('grubs', t, forced);
    if (wait !== undefined) {
      armed('grubs', t + wait, (tt, ff) => grub(tt, n, last, ff));
      return;
    }
    let s: Side = forced ?? (n > 1 && rng() < 0.6 && ROLES.some((r) => alive(last, r, t)) ? last : pickLive(t, K_GRUB));
    if (!forced) {
      const f = freeTaker(s, t);
      if (f === undefined) {
        armed('grubs', bigUntil(s, t) + randInt(5, 30, rng), (tt, ff) => grub(tt, n, last, ff));
        return;
      }
      s = f;
    }
    grubs[s]++;
    const pres = objectivePresence(t, s, 'grubs', objMode(s, t, forced));
    const gc = credit('grubs', s, 'grubs', t, pres.crew);
      if (gc.partner && !pres.crew.includes(gc.partner)) pres.crew.push(gc.partner);
    add(t, 'grubs', s, `${gc.who} takes a Void Grub (${n} of 3)`, { by: gc.role, crew: pres.crew, foes: pres.foes });
    if (n < 3) armed('grubs', t + randInt(10, 70, rng), (tt, f) => grub(tt, n + 1, s, f));
  };

  // Drakes: first at 5:00, then 5 minutes after each kill. A fourth drake brings the Elder.
  // Only three drake kinds exist in a game: the first two (different) and the Soul kind for the rest.
  const pool = shuffle(DRAKE_KINDS, rng);
  const drakeKinds: DrakeKind[] = [pool[0], pool[1], pool[2]];
  let drakesSpawned = 0;
  let elderSpawned = false;
  /**
   * Baron and Elder are decided early: BIG_LEAD seconds before the take the taker commits all five and the other side
   * chooses to contest at the pit (all five) or to split off for a tower or a Dragon (a side that is far behind is
   * less likely to contest). Nobody committed does anything else in that window.
   */
  const bigObjective = (key: 'baron' | 'elder', planAt: number, K: number, run: (t: number, s: Side, contest: boolean, forced: boolean) => void) => {
    armed(key, planAt, (tP, forced) => {
      if (ended) return;
      const s = forced ?? pickLive(tP, K);
      if (forced !== undefined) {
        run(tP, s, false, true);
        return;
      }
      const foe = foeOf(s);
      const foeLiving = ROLES.filter((r) => alive(foe, r, tP)).length;
      const behind = (foe === 'blue' ? 1 : -1) * edge(tP);
      // Contest only if it can win: a side that is behind needs a near-full team, and the further behind, the less it tries.
      const contest = foeLiving >= (behind < -1 ? 4 : 3) && rng() < clampN(0.9 + 0.2 * clampN(behind, -4, 1), 0.1, 0.92);
      const tTake = tP + BIG_LEAD;
      bigWin.push({ side: s, from: tP, to: tTake + 25 });
      if (contest) bigWin.push({ side: foe, from: tP, to: tTake + 25 });
      at(tTake, (t) => run(t, s, contest, false));
      if (!contest) {
        // The other side splits: a Dragon or Herald if one is up, otherwise a tower (it may find nothing worth doing).
        at(tP + randInt(10, 40, rng), (t) => {
          if (ended || rng() < 0.15) return;
          const f = pending['dragon'] ?? pending['herald'] ?? pending['grubs'];
          if (f && rng() < 0.65) f(t, foe);
          else towerStep(t, foe);
        });
      }
    });
  };
  const elder = (spawnT: number) => {
    add(spawnT, 'spawn', null, 'Elder Dragon spawns');
    const takeAt = spawnT + randInt(40, 160, rng);
    bigObjective('elder', Math.max(spawnT + 1, takeAt - BIG_LEAD), K_ELDER, (t, s, contest, forced) => {
      if (ended) return;
      elderUntil[s] = t + BUFF_SEC.elder;
      const pres = objectivePresence(t, s, 'elder', forced ? 'calm' : contest ? 'fight' : 'calm');
      const holders = ROLES.filter((r) => alive(s, r, t));
      buffHold.elder[s] = { t0: t, roles: holders };
      const ec = credit('elder', s, 'elder', t, pres.crew);
      if (ec.partner && !pres.crew.includes(ec.partner)) pres.crew.push(ec.partner);
      add(t, 'elder', s, `${ec.who} slays the Elder Dragon!`, { by: ec.role, crew: pres.crew, foes: pres.foes, holders });
      buffPush(s, t, BUFF_SEC.elder, 'elder');
      at(t + BUFF_SEC.elder, (tt) => add(tt, 'buff', s, `${sideName(s)}'s Elder Dragon buff fades`));
      at(t + 360, elder);
    });
  };
  const drake = (spawnT: number) => {
    if (elderSpawned) return;
    add(spawnT, 'spawn', null, 'Dragon spawns', { drake: drakeKinds[Math.min(drakesSpawned, 2)] });
    const dragonBody = (t: number, forced?: Side) => {
      if (elderSpawned || ended) return;
      const wait = outranked('dragon', t, forced);
      if (wait !== undefined) {
        armed('dragon', t + wait, dragonBody);
        return;
      }
      let s = forced ?? pickLive(t, K_DRAKE);
      if (!forced) {
        const f = freeTaker(s, t);
        if (f === undefined) {
          armed('dragon', bigUntil(s, t) + randInt(5, 30, rng), dragonBody);
          return;
        }
        s = f;
      }
      const kind = drakeKinds[Math.min(drakesSpawned, 2)];
      drakesSpawned++;
      drakes[s]++;
      totals[s].dragons++;
      const soul = !forced && soulPoint() && ROLES.filter((r) => alive(foeOf(s), r, t)).length >= 3;
      const pres = objectivePresence(t, s, 'dragon', soul ? 'fight' : objMode(s, t, forced));
      const dc = credit('dragon', s, 'dragon', t, pres.crew);
      if (dc.partner && !pres.crew.includes(dc.partner)) pres.crew.push(dc.partner);
      add(t, 'dragon', s, `${dc.who} slays the ${cap(kind)} Drake (${drakes[s]} total)`, { drake: kind, by: dc.role, crew: pres.crew, foes: pres.foes });
      if (drakes[s] === 4) {
        add(t, 'buff', s, `${sideName(s)} claims the ${cap(drakeKinds[2])} Dragon Soul!`);
        elderSpawned = true;
        // The Elder needs a team with four drakes, then the usual 5 minute wait, and never spawns before 35:00.
        at(Math.max(ELDER_TIMER, t + 300), elder);
      } else {
        drake(t + 300);
      }
    };
    armed('dragon', spawnT + randInt(20, 110, rng), dragonBody);
  };

  // Rift Herald (15:00) and Baron (20:00, back every 6 minutes).
  const baron = (spawnT: number, first: boolean) => {
    add(spawnT, 'spawn', null, 'Baron Nashor spawns');
    const takeAt = spawnT + (first ? randInt(40, 260, rng) : randInt(30, 200, rng));
    bigObjective('baron', Math.max(spawnT + 1, takeAt - BIG_LEAD), K_BARON, (t, s, contest, forced) => {
      if (ended) return;
      baronUntil[s] = t + BUFF_SEC.baron;
      totals[s].barons++;
      const pres = objectivePresence(t, s, 'baron', forced ? 'calm' : contest ? 'fight' : 'calm');
      const holders = ROLES.filter((r) => alive(s, r, t));
      buffHold.baron[s] = { t0: t, roles: holders };
      const bc = credit('baron', s, 'baron', t, pres.crew);
      if (bc.partner && !pres.crew.includes(bc.partner)) pres.crew.push(bc.partner);
      add(t, 'baron', s, `${bc.who} takes Baron Nashor!`, { by: bc.role, crew: pres.crew, foes: pres.foes, holders });
      buffPush(s, t, BUFF_SEC.baron, 'baron');
      at(t + BUFF_SEC.baron, (tt) => add(tt, 'buff', s, `${sideName(s)}'s Hand of Baron fades`));
      at(t + 360, (tt) => baron(tt, false));
    });
  };

  add(30, 'spawn', null, 'Minions spawn');
  at(150 + randInt(85, 200, rng), kill);
  at(660 + randInt(0, 120, rng), towerStep);
  at(300, drake);
  at(480, (t) => {
    add(t, 'spawn', null, 'Void Grubs spawn');
    armed('grubs', t + randInt(40, 200, rng), (tt, f) => grub(tt, 1, 'blue', f));
  });
  at(900, (t) => {
    add(t, 'spawn', null, 'Rift Herald spawns');
    const heraldBody = (tt: number, forced?: Side) => {
      if (ended) return;
      const wait = outranked('herald', tt, forced);
      if (wait !== undefined) {
        armed('herald', tt + wait, heraldBody);
        return;
      }
      let s = forced ?? pickLive(tt, K_HERALD);
      if (!forced) {
        const f = freeTaker(s, tt);
        if (f === undefined) {
          armed('herald', bigUntil(s, tt) + randInt(5, 30, rng), heraldBody);
          return;
        }
        s = f;
      }
      heraldUntil[s] = tt + BUFF_SEC.herald;
      const pres = objectivePresence(tt, s, 'herald', objMode(s, tt, forced));
      const hc = credit('herald', s, 'herald', tt, pres.crew);
      if (hc.partner && !pres.crew.includes(hc.partner)) pres.crew.push(hc.partner);
      add(tt, 'herald', s, `${hc.who} takes the Rift Herald`, { by: hc.role, crew: pres.crew, foes: pres.foes });
    };
    armed('herald', t + randInt(30, 240, rng), heraldBody);
  });
  at(1200, (t) => baron(t, true));
  // Safety net: a game that somehow drags past 50 minutes goes to the team with more towers.
  at(3000, (t) => {
    if (ended) return;
    ended = true;
    winner = towerCount.blue === towerCount.red ? (edge(t) >= 0 ? 'blue' : 'red') : towerCount.blue > towerCount.red ? 'blue' : 'red';
    endT = t + 60;
    const nc = credit('nexus', winner, undefined, endT);
    add(endT, 'nexus', winner, `${nc.who} destroys the Nexus. Victory!`, { by: nc.role });
  });

  for (let guard = 0; guard < 4000 && queue.length; guard++) {
    queue.sort((a, b) => a.t - b.t);
    const next = queue.shift() as Action;
    if (next.t > endT) break;
    next.run(next.t);
  }

  // The winners need time to walk into the base: the Nexus never falls sooner than a map crossing after the last
  // objective, or half of one after the winners' last kill.
  const nexusEv = events.find((e) => e.kind === 'nexus');
  if (nexusEv && nexusEv.side) {
    const cross = crossingSec(nexusEv.t);
    let need = nexusEv.t;
    for (const e of events) {
      if (e.t >= nexusEv.t) continue;
      if (e.kind === 'baron' || e.kind === 'elder' || e.kind === 'dragon' || e.kind === 'herald' || e.kind === 'grubs') need = Math.max(need, e.t + Math.round(1.2 * cross));
      else if ((e.kind === 'kill' || e.kind === 'firstblood') && e.side === nexusEv.side) need = Math.max(need, e.t + Math.round(0.5 * cross));
    }
    if (need > nexusEv.t) {
      nexusEv.t = need;
      endT = need;
    }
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
    else if (e.kind === 'inhibitor') give(s, e.by ?? 'top', 50);
    else if (e.kind === 'dragon') give(s, e.by ?? 'jungle', 25);
    else if (e.kind === 'grubs') give(s, e.by ?? 'jungle', 30);
    else if (e.kind === 'herald') {
      giveAll(s, 20);
      give(s, e.by ?? 'jungle', 100);
    } else if (e.kind === 'baron') {
      giveAll(s, 300);
      give(s, e.by ?? 'jungle', 25);
    } else if (e.kind === 'elder') {
      giveAll(s, 250);
      give(s, e.by ?? 'jungle', 100);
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
