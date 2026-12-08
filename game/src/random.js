// A small seeded random number generator (mulberry32): the same seed gives the same match,
// which is what makes the screenshot scenes repeatable and the game testable.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random number in [lo, hi). */
export function between(random, lo, hi) {
  return lo + random() * (hi - lo);
}

/** A random whole number in [lo, hi]. */
export function betweenInt(random, lo, hi) {
  return Math.floor(between(random, lo, hi + 1));
}

/** A random item of a list, or undefined when the list is empty. */
export function pick(random, list) {
  return list.length === 0 ? undefined : list[Math.floor(random() * list.length)];
}
