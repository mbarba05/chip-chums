/**
 * Seeded pseudo-random number generation.
 *
 * Game logic never calls Math.random(). Instead every random decision draws
 * from an Rng created from a seed string. The same seed always produces the
 * same sequence, which makes hands replayable (great for debugging and tests)
 * and is what the provably fair shuffle is built on.
 *
 * Algorithm: the seed string is hashed to 128 bits with cyrb128, which feeds
 * sfc32 ("Small Fast Counting" generator). sfc32 passes PractRand and is
 * plenty for shuffling cards. Fairness against a cheating server comes from
 * the commit–reveal scheme, not from the generator itself.
 */
export interface Rng {
  /** Uniform 32-bit unsigned integer. */
  nextUint32(): number;
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [0, maxExclusive). Unbiased (uses rejection sampling). */
  int(maxExclusive: number): number;
}

/** Hash a string to four 32-bit words (cyrb128 by bryc, public domain). */
function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703,
    h2 = 3144134277,
    h3 = 1013904242,
    h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export function createRng(seed: string): Rng {
  let [a, b, c, d] = cyrb128(seed);

  const nextUint32 = (): number => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    const t = (a + b + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };

  // Warm up: discard the first outputs so similar seeds diverge quickly.
  for (let i = 0; i < 15; i++) nextUint32();

  return {
    nextUint32,
    next: () => nextUint32() / 2 ** 32,
    int(maxExclusive) {
      if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 2 ** 32) {
        throw new RangeError(`maxExclusive must be an integer in [1, 2^32], got ${maxExclusive}`);
      }
      // Reject values from the incomplete final "bucket" so every result is
      // equally likely. A plain `x % n` would slightly favour small numbers.
      const limit = 2 ** 32 - (2 ** 32 % maxExclusive);
      let x: number;
      do x = nextUint32();
      while (x >= limit);
      return x % maxExclusive;
    },
  };
}

/**
 * Fisher–Yates shuffle. Returns a new array and leaves the input untouched.
 * Every permutation is equally likely given a uniform `rng.int`.
 */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}
