import { BUFF_SEC, teamGold, type MatchEvent, type MatchResult } from '@/engine/matchSim';
import { ROLES, type Role } from '@/types/run';
import type { Side } from '@/types/season';

// Presentation layer for the animated minimap. It reads a finished match's event log and
// works out where the ten champions are at any moment. It never touches the sim, so results
// and balance are unchanged. Coordinates are 0 to 1 over the map image: blue base bottom-left,
// red base top-right.

export type Pt = { x: number; y: number };
export type Lane = 'top' | 'mid' | 'bot';
const LANES: Lane[] = ['top', 'mid', 'bot'];
const foe = (s: Side): Side => (s === 'blue' ? 'red' : 'blue');
const mirror = (p: Pt): Pt => ({ x: 1 - p.x, y: 1 - p.y });
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (v: number) => {
  const c = clamp(v, 0, 1);
  return c * c * (3 - 2 * c);
};
const lerp = (a: Pt, b: Pt, k: number): Pt => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
const hash = (n: number) => ((Math.imul(Math.floor(n) + 7919, 2654435761) >>> 0) % 100000) / 100000;

// ---- Map geometry (blue side; red is the point mirror) ----------------------------------
const BLUE_TOWERS: Record<Lane, Pt[]> = {
  top: [{ x: 0.07, y: 0.29 }, { x: 0.1, y: 0.53 }, { x: 0.08, y: 0.7 }],
  mid: [{ x: 0.4, y: 0.56 }, { x: 0.34, y: 0.67 }, { x: 0.25, y: 0.75 }],
  bot: [{ x: 0.71, y: 0.91 }, { x: 0.46, y: 0.9 }, { x: 0.29, y: 0.91 }],
};
const BLUE_NEXUS_TOWERS: Pt[] = [{ x: 0.13, y: 0.84 }, { x: 0.16, y: 0.88 }];
const BASE: Record<Side, Pt> = { blue: { x: 0.08, y: 0.93 }, red: { x: 0.92, y: 0.07 } };
const LANE_CENTER: Record<Lane, Pt> = { top: { x: 0.12, y: 0.12 }, mid: { x: 0.5, y: 0.5 }, bot: { x: 0.88, y: 0.88 } };
const PIT = {
  baron: { x: 0.31, y: 0.3 },
  herald: { x: 0.31, y: 0.3 },
  grubs: { x: 0.31, y: 0.3 },
  dragon: { x: 0.67, y: 0.7 },
  elder: { x: 0.67, y: 0.7 },
} as const;
type PitKey = keyof typeof PIT;

/** Laning spots (blue; red uses the same lane with the other side of its centre). */
const LANE_SPOT: Record<Side, Record<Role, Pt>> = {
  blue: {
    top: { x: 0.12, y: 0.26 },
    jungle: { x: 0.27, y: 0.52 },
    mid: { x: 0.45, y: 0.55 },
    adc: { x: 0.74, y: 0.88 },
    support: { x: 0.69, y: 0.89 },
  },
  red: {
    top: { x: 0.26, y: 0.12 },
    jungle: { x: 0.73, y: 0.48 },
    mid: { x: 0.55, y: 0.45 },
    adc: { x: 0.88, y: 0.74 },
    support: { x: 0.89, y: 0.69 },
  },
};
const OPP: Record<Lane, Lane> = { top: 'bot', mid: 'mid', bot: 'top' };
const ROLE_LANE: Record<Role, Lane | null> = { top: 'top', jungle: null, mid: 'mid', adc: 'bot', support: 'bot' };

export type TowerMark = { side: Side; lane: Lane | 'nexus'; tier: number; at: Pt; downAt?: number };
export type Beat = {
  t: number;
  kind: MatchEvent['kind'] | 'fight';
  side: Side | null;
  text: string;
  focus?: Pt;
  /** Players who run to the focus point. */
  go: { side: Side; role: Role }[];
  /** Players who die in this beat. */
  dead: { side: Side; role: Role }[];
};
/** A tower that falls: `side` is the attacker; `mark` is the foe's tower. */
export type Fall = { t: number; side: Side; mark: TowerMark };
/** A neutral objective being taken. `start` is when it spawned (or 60s before the take). */
export type PitFight = { key: PitKey; start: number; t: number; taker: Side };
/** One kill, as a small fight: winners run in, the victim dies. */
export type Skirmish = { t: number; side: Side; winners: Role[]; victim: Role; pit?: PitKey; lane: Lane };
export type MapTimeline = {
  beats: Beat[];
  towers: TowerMark[];
  kills: { t: number; side: Side; role: Role }[];
  falls: Fall[];
  pits: PitFight[];
  skirmishes: Skirmish[];
  /** Base sieges: `side` is the attacker; they last until `until`. */
  inhibs: { t: number; side: Side; until: number }[];
};

function pitOf(e: MatchEvent): PitKey | undefined {
  if (e.kind === 'baron') return 'baron';
  if (e.kind === 'elder') return 'elder';
  if (e.kind === 'dragon') return 'dragon';
  if (e.kind === 'grubs') return 'grubs';
  if (e.kind === 'herald') return 'herald';
  return undefined;
}

function buildTowers(events: MatchEvent[]): { towers: TowerMark[]; falls: Fall[] } {
  const falls: Fall[] = [];
  const towers: TowerMark[] = [];
  for (const side of ['blue', 'red'] as Side[]) {
    const place = (p: Pt) => (side === 'blue' ? p : mirror(p));
    // The map is point-symmetric, so red's mirrored top-lane towers sit in the physical bottom lane and vice versa.
    for (const lane of LANES) BLUE_TOWERS[lane].forEach((p, i) => towers.push({ side, lane: side === 'blue' ? lane : OPP[lane], tier: i + 1, at: place(p) }));
    BLUE_NEXUS_TOWERS.forEach((p, i) => towers.push({ side, lane: 'nexus', tier: i + 1, at: place(p) }));
  }
  // The side that destroys the k-th tower takes one of the foe's: lane towers outside in, nexus towers last.
  const taken: Record<Side, number> = { blue: 0, red: 0 };
  for (const e of events) {
    if (e.kind !== 'tower' || !e.side) continue;
    const victim = foe(e.side);
    taken[e.side]++;
    const mine = towers.filter((t) => t.side === victim && t.downAt === undefined);
    if (e.lane && e.tier) {
      const exact = mine.find((t) => t.lane === e.lane && t.tier === e.tier);
      if (exact) {
        exact.downAt = e.t;
        falls.push({ t: e.t, side: e.side, mark: exact });
        continue;
      }
    }
    const open = LANES.filter((l) => mine.some((t) => t.lane === l));
    let pick: TowerMark | undefined;
    if (open.length) {
      const lane = open[Math.floor(hash(e.t * 3 + taken[e.side]) * open.length)];
      pick = mine.filter((t) => t.lane === lane).sort((a, b) => a.tier - b.tier)[0];
    } else pick = mine.sort((a, b) => a.tier - b.tier)[0];
    if (pick) {
      pick.downAt = e.t;
      falls.push({ t: e.t, side: e.side, mark: pick });
    }
  }
  return { towers, falls };
}

export function buildMapTimeline(match: MatchResult): MapTimeline {
  const events = match.events;
  const { towers, falls } = buildTowers(events);
  const kills: MapTimeline['kills'] = [];
  const beats: Beat[] = [];
  const team = (side: Side, roles: Role[]) => roles.map((role) => ({ side, role }));
  const objTimes = events.filter((e) => pitOf(e)).map((e) => e.t);

  // Kills: first blood, fights at objectives, 3+ kill fights and early jungle ganks become beats.
  const killEvents = events.filter((e) => (e.kind === 'kill' || e.kind === 'firstblood') && e.killer && e.victim);
  for (const e of killEvents) kills.push({ t: e.t, side: e.side as Side, role: e.killer as Role });
  let i = 0;
  while (i < killEvents.length) {
    let j = i;
    while (j + 1 < killEvents.length && killEvents[j + 1].t - killEvents[j].t <= 25) j++;
    const cluster = killEvents.slice(i, j + 1);
    i = j + 1;
    const first = cluster[0];
    const nearObj = events.find((o) => pitOf(o) && o.t >= first.t - 25 && o.t <= cluster[cluster.length - 1].t + 25);
    const gank = first.t < 840 && cluster.some((k) => k.killer === 'jungle' || k.helpers?.includes('jungle'));
    if (!(first.kind === 'firstblood' || nearObj || cluster.length >= 3 || gank)) continue;
    const winSide = first.side as Side;
    const roles = (s: Side) => new Set<Role>();
    const winners = roles(winSide);
    const losers = roles(foe(winSide));
    for (const k of cluster) {
      winners.add(k.killer as Role);
      (k.helpers ?? []).forEach((h) => winners.add(h));
      losers.add(k.victim as Role);
    }
    let focus: Pt;
    if (nearObj) focus = PIT[pitOf(nearObj) as PitKey];
    else {
      const kr = first.killer as Role;
      const lane = ROLE_LANE[kr] ?? LANES[Math.floor(hash(first.t) * 3)];
      focus = LANE_CENTER[lane];
    }
    const more = cluster.length > 1 ? ` (+${cluster.length - 1} more ${cluster.length === 2 ? 'kill' : 'kills'})` : '';
    beats.push({
      t: first.t,
      kind: first.kind === 'firstblood' ? 'firstblood' : 'fight',
      side: winSide,
      text: `${first.text}${more}`,
      focus,
      go: [...team(winSide, [...winners]), ...team(foe(winSide), [...losers])],
      dead: cluster.map((k) => ({ side: foe(k.side as Side), role: k.victim as Role })),
    });
  }

  // Objectives, inhibitors, the Nexus and the Soul.
  for (const e of events) {
    const pit = pitOf(e);
    if (pit && e.side) {
      const roles: Role[] =
        e.kind === 'grubs' ? ['jungle', 'top'] : e.kind === 'herald' ? ['jungle', 'top', 'mid'] : e.kind === 'dragon' && e.t < 840 ? ['jungle', 'adc', 'support', 'mid'] : [...ROLES];
      beats.push({ t: e.t, kind: e.kind, side: e.side, text: e.text, focus: PIT[pit], go: team(e.side, roles), dead: [] });
    } else if ((e.kind === 'inhibitor' || e.kind === 'nexus') && e.side) {
      const lane = LANES[Math.floor(hash(e.t) * 3)];
      const foeSide = foe(e.side);
      const focus = e.kind === 'nexus' ? BASE[foeSide] : lerp(foeSide === 'blue' ? BLUE_TOWERS[lane][2] : mirror(BLUE_TOWERS[lane][2]), BASE[foeSide], 0.25);
      beats.push({ t: e.t, kind: e.kind, side: e.side, text: e.text, focus, go: team(e.side, [...ROLES]), dead: [] });
    } else if (e.kind === 'buff' && e.text.includes('Soul') && e.side) {
      beats.push({ t: e.t, kind: 'buff', side: e.side, text: e.text, go: [], dead: [] });
    }
  }
  // Towers: the first one, then every third for each side.
  const count: Record<Side, number> = { blue: 0, red: 0 };
  let seen = 0;
  for (const e of events) {
    if (e.kind !== 'tower' || !e.side) continue;
    count[e.side]++;
    seen++;
    if (seen !== 1 && count[e.side] % 3 !== 0) continue;
    const mark = towers.find((t) => t.downAt === e.t && t.side === foe(e.side as Side));
    beats.push({
      t: e.t,
      kind: 'tower',
      side: e.side,
      text: e.text,
      focus: mark?.at,
      go: team(e.side, [(e.by as Role) ?? 'top', 'jungle', 'mid']),
      dead: [],
    });
  }
  beats.sort((a, b) => a.t - b.t);
  // Layers used by the movement model: every kill is a small skirmish, every neutral objective a contest.
  const skirmishes: Skirmish[] = [];
  for (const e of killEvents) {
    const winSide = e.side as Side;
    const victim = e.victim as Role;
    const killer = e.killer as Role;
    const near = events.find((o) => pitOf(o) && Math.abs(o.t - e.t) <= 25);
    const laneOf = (r: Role) => ROLE_LANE[r];
    const lane = laneOf(killer) ?? laneOf(victim) ?? LANES[Math.floor(hash(e.t) * 3)];
    skirmishes.push({ t: e.t, side: winSide, winners: [killer, ...(e.helpers ?? [])], victim, pit: near ? pitOf(near) : undefined, lane });
  }
  const pits: PitFight[] = [];
  for (const e of events) {
    const key = pitOf(e);
    if (!key || !e.side) continue;
    let start = e.t - 60;
    for (const o of events) {
      if (o.t > e.t) break;
      if (o.kind === 'spawn' && o.text.includes(key === 'grubs' ? 'Grubs' : key === 'herald' ? 'Herald' : key === 'dragon' ? 'Dragon spawns' : key === 'baron' ? 'Baron' : 'Elder')) start = Math.max(o.t, e.t - 60);
    }
    pits.push({ key, start, t: e.t, taker: e.side });
  }
  const inhibs: MapTimeline['inhibs'] = events.filter((e) => e.kind === 'inhibitor' && e.side).map((e) => ({ t: e.t, side: e.side as Side, until: e.t + 300 }));
  for (const f of falls) if (f.mark.lane === 'nexus') inhibs.push({ t: f.t, side: f.side, until: match.durationSec + 60 });
  return { beats, towers, kills, falls, pits, skirmishes, inhibs };
}

// ---- Positions ----------------------------------------------------------------------------
// Every icon has a baseline job (hold its lane, or clear the jungle) that other layers pull it
// away from: sieging or defending the tower that is about to fall, contesting a neutral objective,
// joining a skirmish. Deaths send it to the fountain until it respawns, then it walks back.

export type IconState = { side: Side; role: Role; x: number; y: number; dead: boolean; hot: boolean; aura?: 'baron' | 'elder' };

const RING = (role: Role, r = 0.03): Pt => {
  const a = (ROLES.indexOf(role) / ROLES.length) * Math.PI * 2;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
};
const add = (p: Pt, d: Pt): Pt => ({ x: p.x + d.x, y: p.y + d.y });
const clampPt = (p: Pt): Pt => ({ x: clamp(p.x, 0.04, 0.96), y: clamp(p.y, 0.04, 0.96) });
const toward = (from: Pt, to: Pt, d: number): Pt => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: from.x + (dx / len) * d, y: from.y + (dy / len) * d };
};
const ramp = (t: number, from: number, to: number) => smooth((t - from) / (to - from));
/** 1 inside [a, b], easing in over `inn` seconds before a and out over `out` seconds after b. */
const window = (t: number, a: number, b: number, inn: number, out: number) => ramp(t, a - inn, a) * (1 - ramp(t, b, b + out));

function respawnSec(t: number) {
  return Math.min(60, 20 + (t / 60) * 1.5);
}

// Lane paths run blue base -> blue inhibitor turret -> inner -> outer -> centre -> red outer -> inner -> inhibitor -> red base.
const laneTowers = (lane: Lane, side: Side): Pt[] => (side === 'blue' ? BLUE_TOWERS[lane] : BLUE_TOWERS[OPP[lane]].map(mirror));
function lanePath(lane: Lane): Pt[] {
  const b = laneTowers(lane, 'blue');
  const r = laneTowers(lane, 'red');
  return [b[2], b[1], b[0], LANE_CENTER[lane], r[0], r[1], r[2]];
}
const PATHS: Record<Lane, Pt[]> = { top: lanePath('top'), mid: lanePath('mid'), bot: lanePath('bot') };
function onPath(lane: Lane, idx: number): Pt {
  const P = PATHS[lane];
  if (idx <= 0) return lerp(BASE.blue, P[0], clamp(idx + 1, 0, 1));
  if (idx >= 6) return lerp(P[6], BASE.red, clamp(idx - 6, 0, 1));
  const i = Math.floor(idx);
  return lerp(P[i], P[i + 1], idx - i);
}

/** Path index of a side's outermost standing tower in a lane (-1 or 7: only the base is left). */
function frontIdx(m: MapTimeline, side: Side, lane: Lane, t: number): number {
  let best = 4;
  for (const x of m.towers) {
    if (x.side !== side || x.lane !== lane || (x.downAt !== undefined && x.downAt <= t)) continue;
    best = Math.min(best, x.tier);
  }
  if (best === 4) return side === 'blue' ? -1 : 7;
  return side === 'blue' ? 3 - best : 3 + best;
}

const JUNGLE_CAMPS: Pt[] = [
  { x: -0.07, y: 0.07 },
  { x: 0.05, y: -0.06 },
  { x: 0.09, y: 0.11 },
  { x: -0.02, y: -0.11 },
  { x: 0.13, y: 0.0 },
];

/** Where a laner stands: between the two front towers, nudged by who is ahead. */
function lanePoint(m: MapTimeline, side: Side, role: Role, lane: Lane, t: number, lead: number): Pt {
  const a = frontIdx(m, 'blue', lane, t);
  const b = frontIdx(m, 'red', lane, t);
  const frac = 0.5 + 0.14 * clamp(side === 'blue' ? lead : -lead, -1, 1);
  const mid = a + (b - a) * frac;
  const idx = side === 'blue' ? Math.min(mid - 0.25, b - 0.4) : Math.max(mid + 0.25, a + 0.4);
  let p = onPath(lane, clamp(idx, -1, 7));
  if (role === 'support') p = add(p, { x: side === 'blue' ? -0.02 : 0.02, y: 0.02 });
  return p;
}

export function iconsAt(m: MapTimeline, match: MatchResult, t: number): IconState[] {
  const events = match.events;
  const goldNow = (s: Side) => teamGold(match, s, t);
  const out: IconState[] = [];
  const group = ramp(t, 600, 1100); // from the mid game the non-laners join the pushes and fights
  const aura = (s: Side): 'baron' | 'elder' | undefined => {
    for (const e of events) {
      if (e.t > t) break;
      if (e.side !== s) continue;
      if (e.kind === 'elder' && t < e.t + BUFF_SEC.elder) return 'elder';
      if (e.kind === 'baron' && t < e.t + BUFF_SEC.baron) return 'baron';
    }
    return undefined;
  };
  const wobble = (role: Role, side: Side): Pt => {
    const k = ROLES.indexOf(role) * 1.7 + (side === 'red' ? 2.3 : 0);
    return { x: Math.sin(t / 8 + k) * 0.007, y: Math.cos(t / 9 + k * 1.3) * 0.007 };
  };

  for (const side of ['blue', 'red'] as Side[]) {
    const lead = clamp((goldNow(side) - goldNow(foe(side))) / 6000, -1, 1);
    const own = BASE[side];
    for (const role of ROLES) {
      const myLane = ROLE_LANE[role];
      // 1. Baseline.
      let p: Pt;
      if (myLane) p = lanePoint(m, side, role, myLane, t, lead);
      else {
        const base = LANE_SPOT[side][role];
        const step = Math.floor(t / 28);
        const camp = (n: number) => {
          const c = JUNGLE_CAMPS[((n % 5) + 5) % 5];
          return add(base, side === 'blue' ? c : { x: -c.x, y: -c.y });
        };
        p = lerp(camp(step), camp(step + 1), ramp(t, step * 28 + 6, step * 28 + 28));
        // After the first clears the jungler shadows the middle of the map.
        p = lerp(p, lerp(lanePoint(m, side, 'mid', 'mid', t, lead), base, 0.35), 0.55 * ramp(t, 330, 600));
      }
      const ring = RING(role, 0.026);

      // 2. Sieges: attack the tower about to fall, or defend it. Base sieges pull everyone in.
      let siege = 0;
      let siegePt: Pt = p;
      const share = (lane: Lane | 'nexus', heavy: boolean) => {
        if (heavy || lane === 'nexus') return 1;
        if (myLane === lane) return 1;
        if (!myLane) return t > 300 ? 0.75 : 0;
        return group * 0.85;
      };
      for (const f of m.falls) {
        if (f.t < t - 30) continue;
        if (f.t > t + 80) break;
        const heavy = f.mark.tier === 3 || f.mark.lane === 'nexus';
        if (f.side === side) {
          const w = window(t, f.t - 25, f.t + 8, 40, 30) * share(f.mark.lane, heavy);
          if (w > siege) {
            siege = w;
            siegePt = add(toward(f.mark.at, f.mark.lane === 'nexus' ? LANE_CENTER.mid : lanePathOutward(f.mark), 0.05), ring);
          }
        } else {
          const w = window(t, f.t - 30, f.t + 5, 35, 20) * share(f.mark.lane, heavy) * (lead > 0.5 ? 0.45 : 1);
          if (w > siege) {
            siege = w;
            siegePt = add(toward(f.mark.at, own, 0.03), ring);
          }
        }
      }
      // A broken inhibitor means a base siege: the defenders fall back to the fountain, the attackers camp outside it.
      for (const ib of m.inhibs) {
        if (t < ib.t - 5 || t > ib.until) continue;
        const w = ramp(t, ib.t - 5, ib.t + 15) * (1 - ramp(t, ib.until - 30, ib.until));
        if (w <= siege) continue;
        siege = w;
        siegePt = ib.side === side ? add(toward(BASE[foe(side)], LANE_CENTER.mid, 0.17), ring) : add(toward(own, LANE_CENTER.mid, 0.05), ring);
      }
      p = lerp(p, siegePt, siege);

      // 3. Neutral objectives: the taker sends the team, the other side contests with what it can spare.
      let pitW = 0;
      let pitPt: Pt = p;
      for (const f of m.pits) {
        if (f.t < t - 15) continue;
        if (f.start > t + 40) break;
        const mine = f.taker === side;
        const roles: Role[] =
          f.key === 'baron' || f.key === 'elder'
            ? mine || lead < 0 ? [...ROLES] : ['jungle', 'support', 'adc']
            : f.key === 'dragon'
              ? ['jungle', 'adc', 'support', ...(group > 0.4 ? (['mid'] as Role[]) : [])]
              : f.key === 'herald'
                ? ['jungle', 'top', 'mid']
                : ['jungle', 'top'];
        if (!roles.includes(role)) continue;
        const w = window(t, f.t - 40, f.t + 4, 25, 15) * (mine ? 1 : lead > 0 ? 0.85 : 0.5);
        if (w > pitW) {
          pitW = w;
          pitPt = add(toward(PIT[f.key], own, 0.045), ring);
        }
      }
      p = lerp(p, pitPt, pitW);

      // 4. Skirmishes: the winners run in, the victim is dragged in and dies.
      let fightW = 0;
      let fightPt: Pt = p;
      for (const k of m.skirmishes) {
        if (k.t < t - 15) continue;
        if (k.t > t + 30) break;
        const winner = k.side === side;
        const involved = winner ? k.winners.includes(role) : k.victim === role;
        if (!involved) continue;
        const spot = k.pit ? PIT[k.pit] : lanePoint(m, 'blue', 'mid', k.lane, t, 0);
        const w = window(t, k.t - 4, k.t + 6, 18, 14);
        if (w > fightW) {
          fightW = w;
          fightPt = add(spot, winner ? ring : { x: -ring.x, y: -ring.y });
        }
      }
      p = lerp(p, fightPt, fightW);

      // 5. Deaths: fountain until respawn, then the walk back.
      let dead = false;
      for (const k of m.skirmishes) {
        if (k.t > t) break;
        if (k.side === side || k.victim !== role) continue;
        const back = k.t + respawnSec(k.t);
        if (t < back) {
          p = lerp(p, own, ramp(t, k.t, k.t + 6));
          dead = true;
        } else if (t < back + 22) p = lerp(own, p, ramp(t, back, back + 22));
      }
      const kc = m.kills.filter((k) => k.t <= t && k.side === side && k.role === role).length;
      p = add(p, wobble(role, side));
      out.push({ side, role, ...clampPt(p), dead, hot: kc >= 3, aura: aura(side) });
    }
  }
  return out;
}

/** The point just outside a tower along its lane (where attackers stand). */
function lanePathOutward(mark: TowerMark): Pt {
  const lane = mark.lane as Lane;
  const P = PATHS[lane];
  const idx = mark.side === 'blue' ? 3 - mark.tier : 3 + mark.tier;
  return P[clamp(mark.side === 'blue' ? idx + 1 : idx - 1, 0, 6)];
}

export function towersAt(m: MapTimeline, t: number) {
  return m.towers.map((x) => ({ ...x, down: x.downAt !== undefined && x.downAt <= t }));
}

/** The beats shown as text: what has happened by `t`, newest last. */
export const beatsUpTo = (m: MapTimeline, t: number) => m.beats.filter((b) => b.t <= t);

export type PitMark = { key: 'baron' | 'herald' | 'grubs' | 'dragon' | 'elder'; at: Pt; drake?: import('@/engine/matchSim').DrakeKind };

/** Objectives that have spawned and not been taken yet. */
export function pitsAt(match: MatchResult, t: number): PitMark[] {
  const up = new Set<PitKey>();
  for (const e of match.events) {
    if (e.t > t) break;
    if (e.kind === 'spawn') {
      if (e.text.startsWith('Baron')) up.add('baron');
      else if (e.text.startsWith('Dragon')) up.add('dragon');
      else if (e.text.startsWith('Elder')) up.add('elder');
      else if (e.text.includes('Herald')) up.add('herald');
      else if (e.text.includes('Grubs')) up.add('grubs');
    } else {
      const k = pitOf(e);
      if (k) {
        // Grubs stay up until the third is taken.
        if (k === 'grubs' && !e.text.includes('3 of 3')) continue;
        up.delete(k);
      }
    }
  }
  let nextDrake: import('@/engine/matchSim').DrakeKind | undefined;
  for (const e of match.events) {
    if (e.t > t) break;
    if (e.kind === 'spawn' && e.text.startsWith('Dragon') && e.drake) nextDrake = e.drake;
  }
  if (!nextDrake) nextDrake = match.events.find((e) => e.kind === 'dragon' && e.t >= t && e.drake)?.drake;
  return [...up].map((key) => ({ key, at: PIT[key], ...(key === 'dragon' && nextDrake ? { drake: nextDrake } : {}) }));
}
