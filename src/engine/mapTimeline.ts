import { respawnSec, BUFF_SEC, teamGold, type MatchEvent, type MatchResult } from '@/engine/matchSim';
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

/** Real seconds a game plays for at 1x (2x is half of this). */
export const VIEW_SECONDS_1X = 120;
/**
 * One "view second" in game seconds: a 120th of the game, but never less than 15, so short games
 * do not run their icons faster than a champion can really walk (a map crossing is 3 of these, 45 game seconds
 * in games up to 30 minutes and 3 real seconds in longer ones).
 */
export const viewUnit = (m: { durationSec: number }) => Math.max(m.durationSec / VIEW_SECONDS_1X, 15);

export type InhibMark = { side: Side; lane: Lane; at: Pt; downAt?: number; upAt?: number };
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
export type PitFight = { key: PitKey; start: number; t: number; taker: Side; crew?: Role[]; foes?: Role[] };
/** One kill, as a small fight: winners run in, the victim dies. */
export type Skirmish = { t: number; side: Side; winners: Role[]; losers: Role[]; victim: Role; pit?: PitKey; lane: Lane };
/** A promise the map keeps: the player named in the text is at this place at this time. */
export type Appt = { T: number; side: Side; role: Role; at?: Pt; lane?: Lane };
/** A trip home (presentation only): channels at its spot from t0 to t1, is in the fountain until t2, then walks back. */
export type Recall = { side: Side; role: Role; t0: number; t1: number; t2: number };
export type MapTimeline = {
  beats: Beat[];
  towers: TowerMark[];
  kills: { t: number; side: Side; role: Role }[];
  falls: Fall[];
  pits: PitFight[];
  skirmishes: Skirmish[];
  appts: Appt[];
  /** Base sieges: `side` is the attacker; they last until `until`. */
  inhibs: { t: number; side: Side; until: number }[];
  /** The six inhibitors themselves (side = the team that owns it): standing, broken at `downAt`, back at `upAt`. */
  inhibMarks: InhibMark[];
  recalls: Recall[];
  /** The Nexus falling: which side takes it and when (the winners are committed to it from a map crossing before). */
  nexus?: { side: Side; t: number };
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

const hash01 = (a: number, b: number, c = 0) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * Who goes home and when. Presentation only: it never changes who wins. A recall happens in a safe moment (no fight
 * just before or soon after, the other team not about to take an objective) after something good happened:
 * a team recall after Baron or Elder, a few players after a Dragon, the laner after a tower or a kill, the jungler
 * after its first full clear and after objectives. A player named in the text around then does not recall.
 */
function planRecalls(match: MatchResult, appts: Appt[], skirmishes: Skirmish[]): Recall[] {
  const V = viewUnit(match);
  const CH = 1.6 * V; // channel
  const SHOP = 1.2 * V; // in the fountain
  const BACK = 3.5 * V; // room to walk back before the next named moment
  const out: Recall[] = [];
  const deadIn = (side: Side, role: Role, a: number, b: number) =>
    skirmishes.some((k) => k.side !== side && k.victim === role && k.t < b && k.t + respawnSec(k.t) > a);
  const objectiveBy = (side: Side, a: number, b: number) =>
    match.events.some((e) => e.side === side && e.t > a && e.t <= b && (pitOf(e) !== undefined || e.kind === 'nexus'));
  const safe = (side: Side, t: number) =>
    !skirmishes.some((k) => k.t > t - 3 && k.t < t + CH + SHOP) && !objectiveBy(foe(side), t, t + 60);
  const tryRecall = (side: Side, role: Role, at: number, solo: boolean, key: number, back = BACK, together = 1): boolean => {
    const t0 = at;
    const t1 = t0 + CH;
    const t2 = t1 + SHOP;
    if (t0 < 100 || t2 + back > match.durationSec - 40) return false;
    if (out.some((o) => o.side === side && o.role === role && Math.abs(t0 - o.t0) < (solo ? 150 : 90))) return false;
    if (appts.some((a) => a.side === side && a.role === role && a.T > t0 - 0.3 * V && a.T < t2 + back)) return false;
    if (deadIn(side, role, t0 - 5, t2 + back * 0.4)) return false;
    if (!safe(side, t0)) return false;
    // Laners and the jungler go one at a time; a team or Dragon recall is allowed to overlap itself.
    if (solo && out.filter((o) => o.side === side && o.t0 < t2 + V && o.t2 > t0 - V).length >= together) return false;
    out.push({ side, role, t0, t1, t2 });
    return true;
  };
  // The jungler's first full clear is 12 camps of 20 seconds.
  for (const side of ['blue', 'red'] as Side[]) tryRecall(side, 'jungle', 250 + 10 * hash01(match.durationSec, side === 'blue' ? 1 : 2), true, 1);
  match.events.forEach((e, n) => {
    if (!e.side) return;
    const side = e.side;
    const k = Math.round(e.t) + n;
    if (e.kind === 'baron' || e.kind === 'elder') {
      ROLES.forEach((role, i) => tryRecall(side, role, e.t + 0.8 * V + i * 0.25 * V, false, k + i, 1.2 * V));
    } else if (e.kind === 'ace') {
      // After an ACE the winners take what is up (an objective, a tower); if they do not, they go home.
      const acted = match.events.some((x) => x.side === side && x.t > e.t && x.t <= e.t + respawnSec(e.t) && (pitOf(x) !== undefined || x.kind === 'tower' || x.kind === 'inhibitor'));
      if (!acted) ROLES.forEach((role, i) => tryRecall(side, role, e.t + 0.6 * V + i * 0.2 * V, false, k + i, 1.5 * V));
    } else if (e.kind === 'dragon') {
      ROLES.forEach((role, i) => {
        if (hash01(k, i, 3) < (role === 'jungle' ? 0.5 : 0.4)) tryRecall(side, role, e.t + 0.8 * V + i * 0.2 * V, false, k + i);
      });
    } else if (e.kind === 'herald' || e.kind === 'grubs') {
      if (hash01(k, 9, 4) < 0.35) tryRecall(side, 'jungle', e.t + 0.8 * V, true, k);
    } else if (e.kind === 'tower' && e.lane && e.lane !== 'nexus') {
      ROLES.filter((r) => ROLE_LANE[r] === e.lane || (ROLE_LANE[r] === null && hash01(k, 5, 6) < 0.3)).forEach((role, i) => {
        if (hash01(k, i, 7) < 0.55) tryRecall(side, role, e.t + 1.2 * V + i * 0.4 * V, true, k + i);
      });
    } else if ((e.kind === 'kill' || e.kind === 'firstblood') && e.killer && hash01(k, 11, 8) < 0.2) {
      tryRecall(side, e.killer, e.t + 1.2 * V, true, k);
    }
  });
  // Everyone also goes home when the gold is in: about every 8 to 10 minutes, at the first safe moment after it is due.
  for (const side of ['blue', 'red'] as Side[]) {
    ROLES.forEach((role, ri) => {
      let due = 200 + 170 * hash01(match.durationSec, ri + 3, side === 'blue' ? 5 : 6);
      for (let n = 0; due < match.durationSec - 150 && n < 8; n++) {
        for (let tryAt = due; tryAt < due + 200; tryAt += 6) if (tryRecall(side, role, tryAt, true, n, BACK, 3)) break;
        due += RECALL_EVERY + 150 * hash01(match.durationSec, ri + 11, n + (side === 'blue' ? 20 : 40));
      }
    });
  }
  return out.sort((a, b) => a.t0 - b.t0);
}
const RECALL_EVERY = 300;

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
    const laneOf = (r: Role) => ROLE_LANE[r];
    // The sim says where each fight happened. Older saved games have no location: guess from the roles.
    const isLane = e.loc === 'top' || e.loc === 'mid' || e.loc === 'bot';
    const lane: Lane = isLane ? (e.loc as Lane) : (laneOf(victim) ?? laneOf(killer) ?? LANES[Math.floor(hash(e.t) * 3)]);
    const pit = e.loc && !isLane ? (e.loc as PitKey) : undefined;
    skirmishes.push({ t: e.t, side: winSide, winners: e.crew ?? [killer, ...(e.helpers ?? [])], losers: e.foes ?? [victim], victim, pit, lane });
  }
  // Appointments: whoever the text names is at the place it names when it happens.
  const appts: Appt[] = [];
  for (const k of skirmishes) {
    for (const r of k.winners) appts.push({ T: k.t, side: k.side, role: r, ...(k.pit ? { at: PIT[k.pit] } : { lane: k.lane }) });
    for (const r of new Set([...k.losers, k.victim])) appts.push({ T: k.t, side: foe(k.side), role: r, ...(k.pit ? { at: PIT[k.pit] } : { lane: k.lane }) });
  }
  for (const f of falls) {
    const e = events.find((x) => x.kind === 'tower' && x.t === f.t && x.side === f.side);
    if (!e?.by) continue;
    const out = f.mark.lane === 'nexus' ? LANE_CENTER.mid : lanePathOutward(f.mark);
    for (const r of new Set([e.by, ...(e.crew ?? [])])) appts.push({ T: f.t, side: f.side, role: r, at: toward(f.mark.at, out, 0.045) });
  }
  for (const e of events) {
    if (!e.by || !e.side) continue;
    const key = pitOf(e);
    if (key) {
      for (const r of new Set([e.by, ...(e.crew ?? [])])) appts.push({ T: e.t, side: e.side, role: r, at: toward(PIT[key], BASE[e.side], 0.03) });
      for (const r of e.foes ?? []) appts.push({ T: e.t, side: foe(e.side), role: r, at: toward(PIT[key], BASE[foe(e.side)], 0.03) });
    }
    else if (e.kind === 'inhibitor') {
      const f = [...falls].reverse().find((x) => x.side === e.side && x.t <= e.t && x.mark.tier === 3);
      if (f) for (const r of new Set([e.by, ...(e.crew ?? [])])) appts.push({ T: e.t, side: e.side, role: r, at: toward(f.mark.at, lanePathOutward(f.mark), 0.03) });
    } else if (e.kind === 'nexus') {
      // Every champion that is alive when the Nexus falls is at the enemy base (a dead one stays grey where it fell).
      for (const r of ROLES) appts.push({ T: e.t, side: e.side, role: r, at: toward(BASE[foe(e.side)], LANE_CENTER.mid, 0.06) });
    }
  }
  appts.sort((a, b) => a.T - b.T);
  const pits: PitFight[] = [];
  for (const e of events) {
    const key = pitOf(e);
    if (!key || !e.side) continue;
    let start = e.t - 60;
    for (const o of events) {
      if (o.t > e.t) break;
      if (o.kind === 'spawn' && o.text.includes(key === 'grubs' ? 'Grubs' : key === 'herald' ? 'Herald' : key === 'dragon' ? 'Dragon spawns' : key === 'baron' ? 'Baron' : 'Elder')) start = Math.max(o.t, e.t - 60);
    }
    pits.push({ key, start, t: e.t, taker: e.side, crew: e.crew, foes: e.foes });
  }
  const inhibs: MapTimeline['inhibs'] = events.filter((e) => e.kind === 'inhibitor' && e.side).map((e) => ({ t: e.t, side: e.side as Side, until: e.t + 300 }));
  for (const f of falls) if (f.mark.lane === 'nexus') inhibs.push({ t: f.t, side: f.side, until: match.durationSec + 60 });
  // The team that has reached the Nexus turrets is the one pushing: the other team's earlier siege is over by then
  // (otherwise the winners would be pulled back to defend while their Nexus attack is on).
  const firstNexus: Partial<Record<Side, number>> = {};
  for (const f of falls) if (f.mark.lane === 'nexus' && firstNexus[f.side] === undefined) firstNexus[f.side] = f.t;
  for (const ib of inhibs) {
    const defender = foe(ib.side);
    const other = firstNexus[defender];
    if (other === undefined) continue;
    if (other > ib.t) ib.until = Math.min(ib.until, other);
    // A siege that starts after the eventual winner is already at the Nexus turrets does not pull the winners home:
    // they are committed (the other team's siege is no longer on the map once the Nexus is the story).
    else if (defender === match.winner) ib.until = ib.t;
  }
  inhibs.sort((x, y) => x.t - y.t);
  // Each inhibitor sits behind its lane's inhibitor turret; the break that follows that turret falling is its.
  const inhibMarks: InhibMark[] = [];
  const brokenEvents = events.filter((e) => e.kind === 'inhibitor' && e.side).map((e) => ({ t: e.t, side: e.side as Side, used: false }));
  for (const tw of towers) {
    if (tw.lane === 'nexus' || tw.tier !== 3) continue;
    const mark: InhibMark = { side: tw.side, lane: tw.lane, at: lerp(tw.at, BASE[tw.side], 0.42) };
    if (tw.downAt !== undefined) {
      const ev = brokenEvents.find((b) => !b.used && b.side === foe(tw.side) && b.t >= (tw.downAt as number));
      if (ev) {
        ev.used = true;
        mark.downAt = ev.t;
        mark.upAt = ev.t + 300;
      }
    }
    inhibMarks.push(mark);
  }
  const recalls = planRecalls(match, appts, skirmishes);
  const nexEv = events.find((e) => e.kind === 'nexus' && e.side);
  const nexus = nexEv ? { side: nexEv.side as Side, t: nexEv.t } : undefined;
  return { beats, towers, kills, falls, pits, skirmishes, appts, inhibs, inhibMarks, recalls, nexus };
}

// ---- Positions ----------------------------------------------------------------------------
// Every icon has a baseline job (hold its lane, or clear the jungle) that other layers pull it
// away from: sieging or defending the tower that is about to fall, contesting a neutral objective,
// joining a skirmish. Deaths send it to the fountain until it respawns, then it walks back.

export type IconState = { side: Side; role: Role; x: number; y: number; dead: boolean; hot: boolean; recall?: 'channel' | 'shop'; aura?: 'baron' | 'elder'; due?: { T: number; x: number; y: number } };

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


// Lane paths run blue base -> blue inhibitor turret -> inner -> outer -> centre -> red outer -> inner -> inhibitor -> red base.
const laneTowers = (lane: Lane, side: Side): Pt[] => (side === 'blue' ? BLUE_TOWERS[lane] : BLUE_TOWERS[OPP[lane]].map(mirror));
function lanePath(lane: Lane): Pt[] {
  const b = laneTowers(lane, 'blue');
  const r = laneTowers(lane, 'red');
  return [b[2], b[1], b[0], LANE_CENTER[lane], r[0], r[1], r[2]];
}
export const PATHS: Record<Lane, Pt[]> = { top: lanePath('top'), mid: lanePath('mid'), bot: lanePath('bot') };
function onPath(lane: Lane, idx: number): Pt {
  const P = PATHS[lane];
  if (idx <= 0) return lerp(BASE.blue, P[0], clamp(idx + 1, 0, 1));
  if (idx >= 6) return lerp(P[6], BASE.red, clamp(idx - 6, 0, 1));
  const i = Math.floor(idx);
  return lerp(P[i], P[i + 1], idx - i);
}

/** Path index of a side's outermost standing tower in a lane (-1 or 7: only the base is left). */
export function frontIdx(m: MapTimeline, side: Side, lane: Lane, t: number): number {
  let best = 4;
  for (const x of m.towers) {
    if (x.side !== side || x.lane !== lane || (x.downAt !== undefined && x.downAt <= t)) continue;
    best = Math.min(best, x.tier);
  }
  if (best === 4) return side === 'blue' ? -1 : 7;
  return side === 'blue' ? 3 - best : 3 + best;
}

/** Blue's jungle camps in clearing order: the top-side half (west of the mid lane), then the bot-side half (its mirror). */
const TOP_SIDE_CAMPS: Pt[] = [
  { x: 0.17, y: 0.62 },
  { x: 0.14, y: 0.51 },
  { x: 0.24, y: 0.47 },
  { x: 0.31, y: 0.57 },
  { x: 0.36, y: 0.48 },
  { x: 0.23, y: 0.4 },
];
const FULL_CLEAR: Pt[] = [...TOP_SIDE_CAMPS, ...TOP_SIDE_CAMPS.map((c) => ({ x: 1 - c.y, y: 1 - c.x })).reverse()];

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

/** The lane a side has lost the most towers in: the one the attackers have opened up. */
function openedLane(m: MapTimeline, victim: Side, t: number): Lane {
  let best: Lane = 'mid';
  let most = -1;
  for (const lane of LANES) {
    const n = m.towers.filter((x) => x.side === victim && x.lane === lane && x.downAt !== undefined && x.downAt <= t).length;
    if (n > most) {
      most = n;
      best = lane;
    }
  }
  return best;
}

export function rawIconsAt(m: MapTimeline, match: MatchResult, t: number): IconState[] {
  const events = match.events;
  const goldNow = (s: Side) => teamGold(match, s, t);
  const out: IconState[] = [];
  // Windows are in 'view seconds': one view second is a 90th of the game, so every game feels the same.
  const V = viewUnit(match);
  const group = ramp(t, 600, 1100); // from the mid game the non-laners join the pushes and fights
  // The Baron or Elder buff belongs to the champions that were alive when it was taken, and a champion who dies loses it.
  const aura = (s: Side, role: Role): 'baron' | 'elder' | undefined => {
    for (const e of events) {
      if (e.t > t) break;
      if (e.side !== s || (e.kind !== 'elder' && e.kind !== 'baron')) continue;
      if (t >= e.t + (e.kind === 'elder' ? BUFF_SEC.elder : BUFF_SEC.baron)) continue;
      if (e.holders && !e.holders.includes(role)) continue;
      const died = events.some((k) => (k.kind === 'kill' || k.kind === 'firstblood') && k.side === foe(s) && k.victim === role && k.t > e.t && k.t <= t);
      if (!died) return e.kind;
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
        // A full clear: every camp on the top-side half of the jungle, then every camp on the bot-side half, then round again.
        // (Red is the point-mirror of blue.) 20 game seconds per camp: 12 clearing, 8 walking to the next one.
        const base = LANE_SPOT[side][role];
        const step = Math.floor(t / 20);
        const camp = (n: number) => {
          const c = FULL_CLEAR[((n % FULL_CLEAR.length) + FULL_CLEAR.length) % FULL_CLEAR.length];
          return side === 'blue' ? c : { x: 1 - c.x, y: 1 - c.y };
        };
        p = lerp(camp(step), camp(step + 1), ramp(t, step * 20 + 12, step * 20 + 20));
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
        if (f.t < t - 3 * V) continue;
        if (f.t > t + 6 * V) break;
        const heavy = f.mark.tier === 3 || f.mark.lane === 'nexus';
        if (f.side === side) {
          const w = window(t, f.t - 0.8 * V, f.t + 0.4 * V, 3.6 * V, 2 * V) * share(f.mark.lane, heavy);
          if (w > siege) {
            siege = w;
            siegePt = add(toward(f.mark.at, f.mark.lane === 'nexus' ? LANE_CENTER.mid : lanePathOutward(f.mark), 0.05), ring);
          }
        } else {
          const w = window(t, f.t - 1.2 * V, f.t + 0.3 * V, 3.2 * V, 1.6 * V) * share(f.mark.lane, heavy) * (lead > 0.5 ? 0.45 : 1);
          if (w > siege) {
            siege = w;
            siegePt = add(toward(f.mark.at, own, 0.03), ring);
          }
        }
      }
      // A base siege (a broken inhibitor, or a fallen nexus turret): the attackers camp outside the lane
      // they have opened, the defenders hold behind its last turret, close to the fountain.
      for (const ib of m.inhibs) {
        if (t < ib.t - 0.2 * V || t > ib.until) continue;
        const w = ramp(t, ib.t - 0.2 * V, ib.t + 1.5 * V) * (1 - ramp(t, ib.until - 1.5 * V, ib.until));
        if (w < siege) continue; // ties go to the most recent siege
        siege = w;
        const victim = foe(ib.side);
        const lane = openedLane(m, victim, t);
        const f = frontIdx(m, victim, lane, t);
        if (ib.side === side) {
          siegePt = add(onPath(lane, clamp(victim === 'red' ? f - 0.7 : f + 0.7, -1, 7)), ring);
        } else {
          siegePt = add(lerp(onPath(lane, clamp(victim === 'red' ? f + 0.5 : f - 0.5, -1, 7)), own, 0.3), ring);
        }
      }
      p = lerp(p, siegePt, siege);

      // 3. Neutral objectives: the taker sends the team, the other side contests with what it can spare.
      let pitW = 0;
      let pitPt: Pt = p;
      for (const f of m.pits) {
        if (f.t < t - 2 * V) continue;
        if (f.start > t + 6 * V) break;
        const mine = f.taker === side;
        const roles: Role[] = f.crew
          ? (mine ? f.crew : (f.foes ?? []))
          : f.key === 'baron' || f.key === 'elder'
            ? mine || lead < 0 ? [...ROLES] : ['jungle', 'support', 'adc']
            : f.key === 'dragon'
              ? ['jungle', 'adc', 'support', ...(group > 0.4 ? (['mid'] as Role[]) : [])]
              : f.key === 'herald'
                ? ['jungle', 'top', 'mid']
                : ['jungle', 'top'];
        if (!roles.includes(role)) continue;
        const w = window(t, f.t - 1.5 * V, f.t + 0.2 * V, 3 * V, 1.5 * V) * (mine || f.crew ? 1 : lead > 0 ? 0.85 : 0.5);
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
        if (k.t < t - 2 * V) continue;
        if (k.t > t + 4 * V) break;
        const winner = k.side === side;
        const involved = winner ? k.winners.includes(role) : k.victim === role || k.losers.includes(role);
        if (!involved) continue;
        const spot = k.pit ? PIT[k.pit] : lanePoint(m, 'blue', 'mid', k.lane, t, 0);
        const w = window(t, k.t - 0.3 * V, k.t + 0.3 * V, 1.8 * V, 1.5 * V);
        if (w > fightW) {
          fightW = w;
          fightPt = add(spot, winner ? ring : { x: -ring.x, y: -ring.y });
        }
      }
      p = lerp(p, fightPt, fightW);

      // 5. Appointments: if the text names this player, he is there when it happens.
      let due: IconState['due'];
      for (const ap of m.appts) {
        if (ap.side !== side || ap.role !== role) continue;
        if (ap.T < t - 0.4 * V) continue;
        if (ap.T > t + 8 * V) break;
        const spot = clampPt(add(ap.at ?? lanePoint(m, 'blue', 'mid', ap.lane as Lane, ap.T, 0), ring));
        const w = window(t, ap.T - 0.3 * V, ap.T + 0.3 * V, 0.9 * V, 0.8 * V);
        if (w > 0) p = lerp(p, spot, w);
        if (ap.T >= t - 0.3 * V && !due) due = { T: ap.T, x: spot.x, y: spot.y };
      }

      // 5b. The final push: the winners are committed to the enemy Nexus from a map crossing (plus a margin) before it falls,
      // spread around it so they do not sit in one pile. Nothing else pulls them away (a dead champion still stays where it fell).
      let pushing = false;
      if (m.nexus && m.nexus.side === side) {
        const t0 = m.nexus.t - Math.max(45, match.durationSec / 40) - 15;
        const w = ramp(t, t0, t0 + 0.4 * V);
        if (w > 0) {
          const spot = clampPt(add(toward(BASE[foe(side)], LANE_CENTER.mid, 0.075), RING(role, 0.04)));
          p = lerp(p, spot, w);
          due = { T: m.nexus.t, x: spot.x, y: spot.y };
          pushing = true;
        }
      }

      // 6. Deaths: the champion is gone from the fight at once and sits in the fountain until it respawns.
      let dead = false;
      for (const k of m.skirmishes) {
        if (k.t > t) break;
        if (k.side === side || k.victim !== role) continue;
        if (t < k.t + respawnSec(k.t)) dead = true;
      }
      if (dead) {
        p = own;
        due = undefined;
      }
      // 7. Recalls: channel where it stands, then sit in the fountain (the track holds it still, then moves it home).
      let recall: IconState['recall'];
      if (!dead && !pushing) {
        for (const rc of m.recalls) {
          if (rc.side !== side || rc.role !== role || t < rc.t0 || t >= rc.t2) continue;
          recall = t < rc.t1 ? 'channel' : 'shop';
          if (recall === 'shop') p = own;
          due = undefined;
          break;
        }
      }
      const kc = m.kills.filter((k) => k.t <= t && k.side === side && k.role === role).length;
      p = add(p, wobble(role, side));
      out.push({ side, role, ...clampPt(p), dead, hot: kc >= 3, aura: aura(side, role), due, recall });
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

export function inhibsAt(m: MapTimeline, t: number) {
  return m.inhibMarks.map((x) => ({ ...x, down: x.downAt !== undefined && x.downAt <= t && !(x.upAt !== undefined && x.upAt <= t) }));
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

// ---- Smoothing and routes -----------------------------------------------------------------------
// The targets above can change abruptly (a tower falls, a fight starts), so the icons chase them:
// each one eases toward its target, never runs faster than a crossing of the map in about three
// and a half view seconds, and long trips follow the lanes (so a push into the base goes through
// the lane that has been opened, not across the walls). The whole track is worked out once per
// game, in 2-second steps.

type NavNode = { p: Pt; to: number[] };
const NAV: NavNode[] = [];
const navAdd = (p: Pt) => NAV.push({ p, to: [] }) - 1;
const navLink = (a: number, b: number) => {
  NAV[a].to.push(b);
  NAV[b].to.push(a);
};
const NAV_LANE: Record<Lane, number[]> = { top: [], mid: [], bot: [] };
const NAV_BASE = { blue: navAdd(BASE.blue), red: navAdd(BASE.red) };
for (const lane of LANES) {
  NAV_LANE[lane] = PATHS[lane].map((pt) => navAdd(pt));
  for (let i = 0; i < 6; i++) navLink(NAV_LANE[lane][i], NAV_LANE[lane][i + 1]);
  navLink(NAV_BASE.blue, NAV_LANE[lane][0]);
  navLink(NAV_BASE.red, NAV_LANE[lane][6]);
}
// Jungle cut-throughs between lanes, and the objective pits.
for (const i of [1, 2, 4, 5]) {
  navLink(NAV_LANE.top[i], NAV_LANE.mid[i]);
  navLink(NAV_LANE.mid[i], NAV_LANE.bot[i]);
}
const NAV_BARON = navAdd(PIT.baron);
const NAV_DRAGON = navAdd(PIT.dragon);
navLink(NAV_BARON, NAV_LANE.mid[3]);
navLink(NAV_BARON, NAV_LANE.top[3]);
navLink(NAV_DRAGON, NAV_LANE.mid[3]);
navLink(NAV_DRAGON, NAV_LANE.bot[3]);

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const nearestNode = (p: Pt) => {
  let best = 0;
  let bd = Infinity;
  NAV.forEach((n, i) => {
    const d = dist(n.p, p);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
};

/** Distances (and next hops) from every node to one target node. Cached: there are only about 30 targets. */
const NAV_FROM = new Map<string, { d: number[]; next: number[] }>();

/** Edges a side cannot walk through right now: the lane step deeper than any standing enemy turret. Returns a key plus the edge set. */
const BLOCKS = new Map<string, { edges: Set<string>; reach: Set<number> }>();
const edgeKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
export function blockedFor(m: MapTimeline, walker: Side, t: number): string {
  const enemy = foe(walker);
  const edges: string[] = [];
  for (const x of m.towers) {
    if (x.side !== enemy || x.lane === 'nexus' || (x.downAt !== undefined && x.downAt <= t)) continue;
    const idx = enemy === 'blue' ? 3 - x.tier : 3 + x.tier;
    const lane = NAV_LANE[x.lane as Lane];
    if (enemy === 'red') edges.push(idx === 6 ? edgeKey(lane[6], NAV_BASE.red) : edgeKey(lane[idx], lane[idx + 1]));
    else edges.push(idx === 0 ? edgeKey(lane[0], NAV_BASE.blue) : edgeKey(lane[idx - 1], lane[idx]));
  }
  edges.sort();
  const key = `${walker}:${edges.join(',')}`;
  if (!BLOCKS.has(key)) {
    // The nodes this side can actually get to from its own fountain without breaking through a standing turret.
    const set = new Set(edges);
    const reach = new Set<number>([NAV_BASE[walker]]);
    const todo = [NAV_BASE[walker]];
    while (todo.length) {
      const u = todo.pop() as number;
      for (const v of NAV[u].to) if (!reach.has(v) && !set.has(edgeKey(u, v))) {
        reach.add(v);
        todo.push(v);
      }
    }
    BLOCKS.set(key, { edges: set, reach });
  }
  return key;
}

function navFrom(target: number, blockKey = '') {
  const ck = `${blockKey}|${target}`;
  let r = NAV_FROM.get(ck);
  if (r) return r;
  const blocked = BLOCKS.get(blockKey)?.edges;
  const d = NAV.map(() => Infinity);
  const next = NAV.map(() => -1);
  const todo = new Set(NAV.map((_, i) => i));
  d[target] = 0;
  while (todo.size) {
    let u = -1;
    for (const i of todo) if (u < 0 || d[i] < d[u]) u = i;
    if (d[u] === Infinity) break;
    todo.delete(u);
    for (const v of NAV[u].to) {
      if (blocked && blocked.has(edgeKey(u, v))) continue;
      const nd = d[u] + dist(NAV[u].p, NAV[v].p);
      if (nd < d[v]) {
        d[v] = nd;
        next[v] = u;
      }
    }
  }
  r = { d, next };
  NAV_FROM.set(ck, r);
  return r;
}

/** The points an icon passes on the way to a target: onto the nearest useful lane node, along the lanes, then off. */
export function wayPoints(o: Pt, target: Pt, blockKey = ''): Pt[] {
  const reach = BLOCKS.get(blockKey)?.reach;
  // The lane node the route ends on: the nearest one this side can really get to.
  let tn = nearestNode(target);
  if (reach && !reach.has(tn)) {
    let bd = Infinity;
    reach.forEach((i) => {
      const dd = dist(NAV[i].p, target);
      if (dd < bd) {
        bd = dd;
        tn = i;
      }
    });
  }
  let { d, next } = navFrom(tn, blockKey);
  let entry = -1;
  let best = Infinity;
  // An icon steps onto the lane graph at a node close to it (never straight across the map), so the
  // route really runs through the lanes and the jungle cut-throughs.
  let nearest = 0;
  NAV.forEach((n, i) => {
    if (dist(o, n.p) < dist(o, NAV[nearest].p)) nearest = i;
  });
  const reachR = 0.45;
  const pick = () =>
    NAV.forEach((n, i) => {
      if (dist(o, n.p) > reachR || (reach && !reach.has(i))) return;
      const c = dist(o, n.p) + d[i];
      if (c < best) {
        best = c;
        entry = i;
      }
    });
  pick();
  if (entry < 0) {
    // Walled in on every route: fall back to the plain lane graph rather than freeze.
    ({ d, next } = navFrom(tn));
    best = Infinity;
    pick();
  }
  const out: Pt[] = [];
  let at = entry;
  if (dist(o, NAV[at].p) < 0.012 && next[at] >= 0) at = next[at]; // already on it: head for the next node
  for (let guard = 0; guard < 40 && at >= 0; guard++) {
    out.push(NAV[at].p);
    if (at === tn) break;
    at = next[at];
  }
  out.push(target);
  return out;
}

/** A planned trip: the lane nodes an icon is committed to, so the route does not flip between near-equal choices every step. */
export type Trip = { goal: Pt; key: string; pts: Pt[] };

/** Moves `o` along a committed trip by at most `reach` (replanning only when the goal or the open lanes change). */
function walkTrip(o: Pt, goal: Pt, reach: number, key: string, trip: Trip | undefined): { at: Pt; trip: Trip | undefined } {
  const direct = dist(o, goal);
  if (direct < 0.14) return { at: direct <= reach ? goal : lerp(o, goal, reach / direct), trip: undefined };
  let tr = trip;
  if (!tr || tr.key !== key || dist(tr.goal, goal) > 0.07 || !tr.pts.length) tr = { goal, key, pts: wayPoints(o, goal, key) };
  const pts = tr.pts.slice();
  let at = o;
  let left = reach;
  while (pts.length) {
    const dd = dist(at, pts[0]);
    if (dd <= left) {
      at = pts.shift() as Pt;
      left -= dd;
    } else {
      at = lerp(at, pts[0], left / dd);
      left = 0;
      break;
    }
  }
  return { at, trip: { goal: tr.goal, key, pts } };
}

/** Moves `o` toward `target` by at most `reach` along the lanes; short hops go straight. */
export function walk(o: Pt, target: Pt, reach: number, blockKey = ''): Pt {
  const direct = dist(o, target);
  if (direct < 0.14) return direct <= reach ? target : lerp(o, target, reach / direct);
  let at = o;
  let left = reach;
  for (const w of wayPoints(o, target, blockKey)) {
    const dd = dist(at, w);
    if (dd <= left) {
      at = w;
      left -= dd;
    } else return lerp(at, w, left / dd);
  }
  return at;
}

/** Length of the lane route from a point to another. */
export function routeLength(o: Pt, target: Pt, blockKey = ''): number {
  const direct = dist(o, target);
  if (direct < 0.14) return direct;
  let len = 0;
  let at = o;
  for (const w of wayPoints(o, target, blockKey)) {
    len += dist(at, w);
    at = w;
  }
  return len;
}

/** Nudges a point out of the range of a standing enemy lane turret, unless the icon is there to attack it. */
function avoidTowers(m: MapTimeline, side: Side, t: number, p: Pt, goal: Pt): Pt {
  let q = p;
  for (const x of m.towers) {
    if (x.side === side || x.lane === 'nexus' || (x.downAt !== undefined && x.downAt <= t)) continue;
    if (dist(goal, x.at) < 0.09) continue;
    const d = dist(q, x.at);
    if (d < 0.045) q = d < 1e-6 ? { x: q.x + 0.045, y: q.y } : lerp(x.at, q, 0.045 / d);
  }
  return q;
}

const TRACK_DT = 2;
const trackCache = new WeakMap<MapTimeline, { match: MatchResult; steps: IconState[][] }>();

function buildTrack(m: MapTimeline, match: MatchResult) {
  const V = viewUnit(match);
  const steps: IconState[][] = [];
  let prev: IconState[] = rawIconsAt(m, match, 0);
  steps.push(prev);
  const trips: (Trip | undefined)[] = prev.map(() => undefined);
  const latch: (number | undefined)[] = prev.map(() => undefined);
  for (let t = TRACK_DT; t <= match.durationSec + TRACK_DT; t += TRACK_DT) {
    const raw = rawIconsAt(m, match, t);
    const bk = { blue: blockedFor(m, 'blue', t), red: blockedFor(m, 'red', t) };
    const next = raw.map((r, i) => {
      let o = prev[i];
      // Dead: the champion stays where it fell (grey, with an X). On respawn it reappears at the fountain and walks out.
      if (!r.dead && r.recall === 'channel') {
        // Recalling: stands still where it is (the channel), then it is sent home.
        trips[i] = undefined;
        latch[i] = undefined;
        return { ...r, x: o.x, y: o.y, due: undefined };
      }
      if (r.dead) {
        trips[i] = undefined;
        return { ...r, x: o.x, y: o.y, due: undefined };
      }
      const wasDown = o.dead || o.recall === 'channel';
      if (wasDown) {
        const home = BASE[r.side];
        o = { ...o, x: home.x, y: home.y };
        trips[i] = undefined;
      }
      const tau = 0.6 * V;
      const vmax = (1 / (3.0 * V)) * TRACK_DT;
      let goal: Pt = r;
      let reach = Math.min(vmax, Math.max(dist(o, r) * (1 - Math.exp(-TRACK_DT / tau)), 0.002));
      // Keep every promise: leave early enough to be at the named spot on time, running faster if needed.
      if (r.due) {
        const spot = { x: r.due.x, y: r.due.y };
        const len = routeLength(o, spot, bk[r.side]);
        const left = Math.max(r.due.T - t, TRACK_DT);
        {
          const need = (len / left) * TRACK_DT;
          // Once an icon has set off for an appointment it keeps going (no flip-flopping between the spot and its post).
          if (need > vmax * 0.3) latch[i] = r.due.T;
          if (latch[i] === r.due.T) {
            goal = spot;
            reach = Math.min(Math.max(reach, need * 1.2), len, vmax * 1.8);
          }
        }
      }
      const w = walkTrip(o, goal, reach, bk[r.side], trips[i]);
      trips[i] = w.trip;
      const q = avoidTowers(m, r.side, t, w.at, goal);
      return { ...r, x: q.x, y: q.y };
    });
    steps.push(next);
    prev = next;
  }
  return steps;
}

export function iconsAt(m: MapTimeline, match: MatchResult, t: number): IconState[] {
  let c = trackCache.get(m);
  if (!c || c.match !== match) {
    c = { match, steps: buildTrack(m, match) };
    trackCache.set(m, c);
  }
  const f = clamp(t / TRACK_DT, 0, c.steps.length - 1.001);
  const i = Math.floor(f);
  const k = f - i;
  return c.steps[i].map((a, n) => {
    const b = c.steps[i + 1][n];
    return { ...a, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  });
}

// ---- Flashes -----------------------------------------------------------------------------------
export type Flash = { key: string; kind: 'kill' | 'objective' | 'tower'; side: Side; x: number; y: number; age: number };

/** Brief marks for what just happened: a burst where someone died, a pulse when an objective or turret goes. */
export function flashesAt(m: MapTimeline, match: MatchResult, t: number): Flash[] {
  const V = viewUnit(match);
  const span = 1.2 * V;
  const out: Flash[] = [];
  for (const e of match.events) {
    if (e.t > t) break;
    if (t - e.t > span || !e.side) continue;
    const age = (t - e.t) / span;
    const key = `${e.kind}-${e.t}`;
    if (e.kind === 'kill' || e.kind === 'firstblood') {
      const victim = icons(m, match, Math.max(0, e.t - 1)).find((i) => i.side !== e.side && i.role === e.victim);
      if (victim) out.push({ key, kind: 'kill', side: e.side, x: victim.x, y: victim.y, age });
    } else if (pitOf(e)) {
      out.push({ key, kind: 'objective', side: e.side, ...PIT[pitOf(e) as PitKey], age });
    } else if (e.kind === 'tower') {
      const f = m.falls.find((x) => x.t === e.t && x.side === e.side);
      if (f) out.push({ key, kind: 'tower', side: e.side, x: f.mark.at.x, y: f.mark.at.y, age });
    } else if (e.kind === 'nexus') out.push({ key, kind: 'tower', side: e.side, x: BASE[foe(e.side)].x, y: BASE[foe(e.side)].y, age });
  }
  return out;
}
const icons = (m: MapTimeline, match: MatchResult, t: number) => iconsAt(m, match, t);
