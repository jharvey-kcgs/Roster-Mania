import { championRole, gamesOn } from '@/data/champions';
import type { Role } from '@/types/run';

// Comfort: 0 to 1, how at home a player is on a champion in the role they play.
// Never played it: 0.35 if it is normally played in that role, 0.10 if not.
// Each game played raises it toward 1 (about 0.75 after 4 games).
export function comfort(year: number, playerId: string, role: Role, champion: string): number {
  const g = gamesOn(year, playerId, champion);
  const base = championRole(champion) === role ? 0.35 : 0.1;
  return Math.min(1, base + (1 - base) * (1 - Math.exp(-g / 3.5)));
}

/** Rating points a champion adds or removes: up to +5 / down to -5. */
export function draftEffect(c: number): number {
  return 10 * (c - 0.5);
}

export type ComfortLabel = 'Signature' | 'Comfortable' | 'Okay' | 'Risky';

export function comfortLabel(c: number): ComfortLabel {
  if (c >= 0.8) return 'Signature';
  if (c >= 0.6) return 'Comfortable';
  if (c >= 0.3) return 'Okay';
  return 'Risky';
}
