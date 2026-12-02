// Seeded PRNG port (mulberry32) + per-trial seed mixing. Bit-for-bit identical to the GS-102 proof engine.

export interface Rng {
  next(): number;
  d100(): number;
}

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, d100: () => 1 + Math.floor(next() * 100) };
}

/** splitmix-style mixing so neighbouring trials are decorrelated and any trial can be replayed. */
export function trialSeed(baseSeed: number, trial: number): number {
  let z = (baseSeed + Math.imul(trial + 1, 0x9e3779b9)) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

/** FNV-1a step used for backtest fingerprints. */
export function fnv1a(h: number, value: number): number {
  return Math.imul(h ^ value, 16777619) >>> 0;
}
export const FNV_OFFSET = 2166136261 >>> 0;
