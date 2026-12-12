import { describe, expect, it } from 'vitest';
import { createRng, shuffle } from './rng';

describe('createRng', () => {
  it('is deterministic for the same seed', () => {
    const a = createRng('table-42');
    const b = createRng('table-42');
    for (let i = 0; i < 100; i++) expect(a.nextUint32()).toBe(b.nextUint32());
  });

  it('produces different sequences for different seeds', () => {
    const a = createRng('seed-a');
    const b = createRng('seed-b');
    const seqA = Array.from({ length: 10 }, () => a.nextUint32());
    const seqB = Array.from({ length: 10 }, () => b.nextUint32());
    expect(seqA).not.toEqual(seqB);
  });

  it('returns floats in [0, 1)', () => {
    const rng = createRng('floats');
    for (let i = 0; i < 10_000; i++) {
      const x = rng.next();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('int() stays in range and hits every value', () => {
    const rng = createRng('range');
    const seen = new Set<number>();
    for (let i = 0; i < 1_000; i++) {
      const x = rng.int(7);
      expect(Number.isInteger(x)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(7);
      seen.add(x);
    }
    expect(seen.size).toBe(7);
  });

  it('int() is roughly uniform (each die face within 5% of expected)', () => {
    const rng = createRng('dice');
    const rolls = 60_000;
    const counts = new Array<number>(6).fill(0);
    for (let i = 0; i < rolls; i++) counts[rng.int(6)]!++;
    for (const c of counts) expect(Math.abs(c - rolls / 6) / (rolls / 6)).toBeLessThan(0.05);
  });

  it.each([0, -1, 1.5, Number.NaN])('int() rejects invalid bound %s', (n) => {
    expect(() => createRng('x').int(n)).toThrow(RangeError);
  });
});

describe('shuffle', () => {
  const items = Array.from({ length: 52 }, (_, i) => i);

  it('returns a permutation of the input', () => {
    const out = shuffle(items, createRng('perm'));
    expect(out).toHaveLength(items.length);
    expect([...out].sort((a, b) => a - b)).toEqual(items);
    expect(out).not.toEqual(items);
  });

  it('does not mutate the input', () => {
    const copy = items.slice();
    shuffle(items, createRng('immutable'));
    expect(items).toEqual(copy);
  });

  it('is reproducible from the seed', () => {
    expect(shuffle(items, createRng('same'))).toEqual(shuffle(items, createRng('same')));
    expect(shuffle(items, createRng('one'))).not.toEqual(shuffle(items, createRng('two')));
  });

  it('produces every permutation of 3 items about equally often', () => {
    const rng = createRng('uniform');
    const runs = 60_000;
    const counts = new Map<string, number>();
    for (let i = 0; i < runs; i++) {
      const key = shuffle(['a', 'b', 'c'], rng).join('');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    for (const c of counts.values()) expect(Math.abs(c - runs / 6) / (runs / 6)).toBeLessThan(0.05);
  });
});
