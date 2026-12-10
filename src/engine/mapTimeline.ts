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
export type MapTimeline = { beats: Beat[]; towers: TowerMark[]; kills: { t: number; side: Side; role: Role }[] };

function pitOf(e: MatchEvent): PitKey | undefined {
  if (e.kind === 'baron') return 'baron';
  if (e.kind === 'elder') return 'elder';
  if (e.kind === 'dragon') return 'dragon';
  if (e.kind === 'grubs') return 'grubs';
  if (e.kind === 'herald') return 'herald';
  return undefined;
}

function buildTowers(events: MatchEvent[]): TowerMark[] {
  const towers: TowerMark[] = [];
  for (const side of ['blue', 'red'] as Side[]) {
    const place = (p: Pt) => (side === 'blue' ? p : mirror(p));
    for (const lane of LANES) BLUE_TOWERS[lane].forEach((p, i) => towers.push({ side, lane, tier: i + 1, at: place(p) }));
    BLUE_NEXUS_TOWERS.forEach((p, i) => towers.push({ side, lane: 'nexus', tier: i + 1, at: place(p) }));
  }
  // The side that destroys the k-th tower takes one of the foe's: lane towers outside in, nexus towers last.
  const taken: Record<Side, number> = { blue: 0, red: 0 };
  for (const e of events) {
    if (e.kind !== 'tower' || !e.side) continue;
    const victim = foe(e.side);
    taken[e.side]++;
    const mine = towers.filter((t) => t.side === victim && t.downAt === undefined);
    const open = LANES.filter((l) => mine.some((t) => t.lane === l));
    let pick: TowerMark | undefined;
    if (open.length) {
      const lane = open[Math.floor(hash(e.t * 3 + taken[e.side]) * open.length)];
      pick = mine.filter((t) => t.lane === lane).sort((a, b) => a.tier - b.tier)[0];
    } else pick = mine.sort((a, b) => a.tier - b.tier)[0];
    if (pick) pick.downAt = e.t;
  }
  return towers;
}

export function buildMapTimeline(match: MatchResult): MapTimeline {
  const events = match.events;
  const towers = buildTowers(events);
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
  return { beats, towers, kills };
}

// ---- Positions ----------------------------------------------------------------------------

export type IconState = { side: Side; role: Role; x: number; y: number; dead: boolean; hot: boolean; aura?: 'baron' | 'elder' };

const RING = (role: Role): Pt => {
  const a = (ROLES.indexOf(role) / ROLES.length) * Math.PI * 2;
  return { x: Math.cos(a) * 0.035, y: Math.sin(a) * 0.035 };
};
const add = (p: Pt, d: Pt): Pt => ({ x: p.x + d.x, y: p.y + d.y });
const clampPt = (p: Pt): Pt => ({ x: clamp(p.x, 0.04, 0.96), y: clamp(p.y, 0.04, 0.96) });

function respawnSec(t: number) {
  return Math.min(60, 20 + (t / 60) * 1.5);
}

/** The most recent objective that has spawned and not been taken yet, as a map point. */
function activePit(events: MatchEvent[], t: number): Pt | undefined {
  let pit: PitKey | undefined;
  for (const e of events) {
    if (e.t > t) break;
    if (e.kind === 'spawn') {
      if (e.text.startsWith('Baron')) pit = 'baron';
      else if (e.text.startsWith('Dragon')) pit = 'dragon';
      else if (e.text.startsWith('Elder')) pit = 'elder';
      else if (e.text.includes('Herald')) pit = 'herald';
      else if (e.text.includes('Grubs')) pit = 'grubs';
    } else if (pitOf(e) && pit === pitOf(e)) pit = undefined;
  }
  return pit ? PIT[pit] : undefined;
}

export function iconsAt(m: MapTimeline, match: MatchResult, t: number): IconState[] {
  const events = match.events;
  const goldNow = (s: Side) => teamGold(match, s, t);
  const out: IconState[] = [];
  const group = smooth((t - 720) / 600);
  const pit = activePit(events, t);
  const standing = (s: Side) => m.towers.filter((x) => x.side === s && (x.downAt === undefined || x.downAt > t));
  const aura = (s: Side): 'baron' | 'elder' | undefined => {
    for (const e of events) {
      if (e.t > t) break;
      if (e.side !== s) continue;
      if (e.kind === 'elder' && t < e.t + BUFF_SEC.elder) return 'elder';
      if (e.kind === 'baron' && t < e.t + BUFF_SEC.baron) return 'baron';
    }
    return undefined;
  };

  for (const side of ['blue', 'red'] as Side[]) {
    const lead = clamp((goldNow(side) - goldNow(foe(side))) / 6000, -1, 1);
    const enemyBase = BASE[foe(side)];
    for (const role of ROLES) {
      // Baseline: lane, then grouping around the next objective or the middle.
      let lane: Pt = LANE_SPOT[side][role];
      if (role === 'jungle') {
        const target = LANE_CENTER[LANES[Math.floor(t / 90) % 3]];
        lane = lerp(LANE_SPOT[side][role], lerp(target, LANE_SPOT[side][role], 0.4), 0.5 + 0.5 * Math.sin(t / 30));
      }
      const mid = LANE_CENTER.mid;
      const groupBase = pit ?? lerp(mid, BASE[side], 0.12);
      const groupSpot = add(lerp(groupBase, BASE[side], pit ? 0.12 : 0), RING(role));
      let p = lerp(lane, groupSpot, group);
      // Ahead: push forward. Behind: fall back to the nearest standing tower, or the base.
      if (lead > 0) p = lerp(p, enemyBase, lead * 0.12);
      else if (lead < 0) {
        const own = standing(side);
        let best: Pt = BASE[side];
        let bd = Infinity;
        for (const tw of own) {
          const d = (tw.at.x - p.x) ** 2 + (tw.at.y - p.y) ** 2;
          if (d < bd) {
            bd = d;
            best = tw.at;
          }
        }
        p = lerp(p, best, -lead * 0.55);
      }
      // Beats: run to the action, then drift back. Deaths send the champion to the fountain.
      let dead = false;
      let bestW = 0;
      for (const b of m.beats) {
        if (b.t > t + 30) break;
        if (t > b.t + 45) continue;
        if (b.dead.some((d) => d.side === side && d.role === role)) {
          const back = b.t + respawnSec(b.t);
          if (t >= b.t && t < back) {
            p = lerp(p, BASE[side], smooth((t - b.t) / 8));
            dead = true;
            bestW = 2;
            continue;
          }
        }
        if (bestW >= 2 || !b.focus || !b.go.some((g) => g.side === side && g.role === role)) continue;
        // Set up 30 seconds ahead, hold through the fight, then walk back over the next 20.
        const w = smooth((t - (b.t - 30)) / 25) * (1 - smooth((t - (b.t + 15)) / 20));
        if (w > bestW) {
          bestW = w;
          p = lerp(p, add(b.focus, side === b.side ? RING(role) : { x: -RING(role).x, y: -RING(role).y }), w);
        }
      }
      const kc = m.kills.filter((k) => k.t <= t && k.side === side && k.role === role).length;
      out.push({ side, role, ...clampPt(p), dead, hot: kc >= 3, aura: aura(side) });
    }
  }
  return out;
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
  const nextDrake = match.events.find((e) => e.kind === 'dragon' && e.t >= t && e.drake)?.drake;
  return [...up].map((key) => ({ key, at: PIT[key], ...(key === 'dragon' && nextDrake ? { drake: nextDrake } : {}) }));
}
