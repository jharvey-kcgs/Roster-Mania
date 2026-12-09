import { CHAMPIONS, championPopularity, championRole } from '@/data/champions';
import { comfort } from '@/engine/champComfort';
import { weightedPick, type Rng } from '@/engine/rng';
import { ROLES, type Role } from '@/types/run';
import type { SeasonPlayer, Side } from '@/types/season';

// Pro draft order: 10 bans and 10 picks. Blue first.
// Ban phase 1: B R B R B R. Pick phase 1: B1 R1 R2 B2 B3 R3.
// Ban phase 2: R B R B. Pick phase 2: R4 B4 B5 R5.
export type DraftStep = { kind: 'ban' | 'pick'; side: Side };
const B: Side = 'blue';
const R: Side = 'red';
export const DRAFT_STEPS: readonly DraftStep[] = [
  ...([B, R, B, R, B, R] as Side[]).map((side) => ({ kind: 'ban' as const, side })),
  ...([B, R, R, B, B, R] as Side[]).map((side) => ({ kind: 'pick' as const, side })),
  ...([R, B, R, B] as Side[]).map((side) => ({ kind: 'ban' as const, side })),
  ...([R, B, B, R] as Side[]).map((side) => ({ kind: 'pick' as const, side })),
];

export type DraftPick = { role: Role; champion: string };
export type DraftState = {
  cursor: number;
  bans: Record<Side, string[]>;
  picks: Record<Side, DraftPick[]>;
  /** Every banned or picked champion. */
  taken: string[];
  /** Fearless: champions already played earlier in the series. Neither side can pick or ban them. */
  locked: string[];
  /** The two rosters, always in ROLES order. */
  players: Record<Side, SeasonPlayer[]>;
  /** Plain-language log, newest last. */
  log: string[];
};

export function newDraft(players: Record<Side, SeasonPlayer[]>, locked: string[] = []): DraftState {
  return {
    cursor: 0,
    bans: { blue: [], red: [] },
    picks: { blue: [], red: [] },
    taken: [],
    locked,
    players,
    log: [],
  };
}

/** Not banned, not picked, and not locked by Fearless. */
export const isAvailable = (d: DraftState, champion: string) =>
  !d.taken.includes(champion) && !d.locked.includes(champion);

export const isDraftDone = (d: DraftState) => d.cursor >= DRAFT_STEPS.length;
export const currentStep = (d: DraftState): DraftStep | undefined => DRAFT_STEPS[d.cursor];

export function openRoles(d: DraftState, side: Side): Role[] {
  return ROLES.filter((r) => !d.picks[side].some((p) => p.role === r));
}

function other(side: Side): Side {
  return side === 'blue' ? 'red' : 'blue';
}

function playerFor(d: DraftState, side: Side, role: Role): SeasonPlayer {
  return d.players[side].find((p) => p.role === role) as SeasonPlayer;
}

export function comfortOf(d: DraftState, side: Side, role: Role, champion: string): number {
  const p = playerFor(d, side, role);
  return comfort(p.year, p.playerId, role, champion);
}

/** Immutable: returns the next state. */
function advance(d: DraftState, patch: Partial<DraftState>, line: string): DraftState {
  return { ...d, ...patch, cursor: d.cursor + 1, log: [...d.log, line] };
}

/** Automatic ban for the side whose turn it is: the enemy's strongest champions. */
export function autoBan(d: DraftState, rng: Rng): DraftState {
  const step = currentStep(d);
  if (!step || step.kind !== 'ban') return d;
  const side = step.side;
  const foe = other(side);
  // Candidate bans: every (enemy player, champion) pair, scored by comfort x rating.
  // Only enemy roles that have not locked in a champion yet are worth banning for.
  const targets = d.players[foe].filter((p) => openRoles(d, foe).includes(p.role));
  const candidates: { champion: string; score: number }[] = [];
  for (const p of targets) {
    for (const champion of CHAMPIONS) {
      if (!isAvailable(d, champion)) continue;
      const c = comfort(p.year, p.playerId, p.role, champion);
      if (c < 0.5) continue;
      candidates.push({ champion, score: c * (p.rating / 100) });
    }
  }
  if (!candidates.length) {
    // No comfortable champions left for the open roles: ban the best remaining fits.
    for (const p of targets) {
      for (const champion of CHAMPIONS) {
        if (!isAvailable(d, champion)) continue;
        const c = comfort(p.year, p.playerId, p.role, champion);
        candidates.push({ champion, score: c * (p.rating / 100) + (championRole(champion) === p.role ? 0.1 : 0) });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates.slice(0, 8);
  const choice = top.length
    ? weightedPick(top, (c) => c.score ** 6, rng).champion
    : (CHAMPIONS.find((c) => isAvailable(d, c)) as string);
  return advance(
    d,
    {
      bans: { ...d.bans, [side]: [...d.bans[side], choice] },
      taken: [...d.taken, choice],
    },
    `${side === 'blue' ? 'Blue' : 'Red'} bans ${choice}`,
  );
}

/** The player (or the AI) locks in a champion for a role. */
export function applyPick(d: DraftState, side: Side, role: Role, champion: string): DraftState {
  const step = currentStep(d);
  if (!step || step.kind !== 'pick' || step.side !== side) return d;
  if (!isAvailable(d, champion) || !openRoles(d, side).includes(role)) return d;
  const who = playerFor(d, side, role);
  return advance(
    d,
    {
      picks: { ...d.picks, [side]: [...d.picks[side], { role, champion }] },
      taken: [...d.taken, champion],
    },
    `${side === 'blue' ? 'Blue' : 'Red'}: ${who.handle} picks ${champion}`,
  );
}

/** AI pick: best mix of comfort, role fit and popularity, with noise. */
export function aiPick(d: DraftState, rng: Rng): DraftState {
  const step = currentStep(d);
  if (!step || step.kind !== 'pick') return d;
  const side = step.side;
  const roles = openRoles(d, side);
  const options: { role: Role; champion: string; score: number }[] = [];
  for (const role of roles) {
    const p = playerFor(d, side, role);
    for (const champion of CHAMPIONS) {
      if (!isAvailable(d, champion)) continue;
      const c = comfort(p.year, p.playerId, role, champion);
      const fit = championRole(champion) === role ? 0.2 : 0;
      options.push({ role, champion, score: c * 1.0 + fit + championPopularity(champion) * 0.25 });
    }
  }
  options.sort((a, b) => b.score - a.score);
  const top = options.slice(0, 6);
  const choice = weightedPick(top, (o) => o.score ** 4, rng);
  return applyPick(d, side, choice.role, choice.champion);
}

/**
 * Runs every automatic step (all bans, and every pick by `aiSide`) until it is
 * the human's turn to pick, or the draft is over.
 */
export function runAuto(d: DraftState, humanSide: Side | null, rng: Rng): DraftState {
  let s = d;
  for (let guard = 0; guard < 40; guard++) {
    const step = currentStep(s);
    if (!step) return s;
    if (step.kind === 'ban') s = autoBan(s, rng);
    else if (step.side !== humanSide) s = aiPick(s, rng);
    else return s;
  }
  return s;
}
