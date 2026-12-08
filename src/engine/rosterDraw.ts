/**
 * Draws `count` distinct entries from `pool` at random (partial
 * Fisher-Yates on a copy). Used for each roster draw: three different
 * team-years per draw. The same team-year can show up again in a later draw,
 * just never twice in the same one.
 *
 * Pure: pass your own `rng` (returning [0, 1)) for tests and simulations.
 */
export function drawTeams<T>(pool: readonly T[], count = 3, rng: () => number = Math.random): T[] {
  const copy = pool.slice();
  const n = Math.min(count, copy.length);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rng() * (copy.length - i));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}
