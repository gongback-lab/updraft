/**
 * Deterministic PRNG (mulberry32).
 *
 * A booth leaderboard is only fair if two players on two devices meet the same
 * targets, so the whole simulation runs off this instead of Math.random().
 */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Turn an arbitrary string into a 32-bit seed (FNV-1a). */
export function seedFromString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Uniform float in [min, max). */
export function between(random, min, max) {
  return min + (max - min) * random();
}

/** Linear interpolation helper used by every difficulty ramp. */
export function lerp(from, to, t) {
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
  return from + (to - from) * clamped;
}
