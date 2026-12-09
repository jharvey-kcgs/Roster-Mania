// Small seedable random number helpers. Pass `Math.random` in the app and a
// seeded generator in tests and simulations.
export type Rng = () => number;

/** mulberry32: tiny, fast, good enough for a game. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pickOne<T>(items: readonly T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length)];
}

/** Picks an item with probability proportional to its weight (weights >= 0). */
export function weightedPick<T>(items: readonly T[], weight: (item: T) => number, rng: Rng): T {
  let total = 0;
  const w = items.map((it) => {
    const x = Math.max(0, weight(it));
    total += x;
    return x;
  });
  if (total <= 0) return pickOne(items, rng);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= w[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

export function randInt(min: number, max: number, rng: Rng): number {
  return min + Math.floor(rng() * (max - min + 1));
}
