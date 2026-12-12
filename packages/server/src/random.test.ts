import { describe, expect, it } from 'vitest';
import { randomHex, randomInt, randomToken, randomUUID } from './random';

describe('random', () => {
  it('makes tokens of the right size from the URL-safe alphabet', () => {
    const t = randomToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(t);
  });

  it('makes hex seeds and UUIDs', () => {
    expect(randomHex(16)).toMatch(/^[0-9a-f]{32}$/);
    expect(randomUUID()).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('draws integers in range, hitting every value', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const n = randomInt(7);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(7);
      seen.add(n);
    }
    expect(seen.size).toBe(7);
    expect(() => randomInt(0)).toThrow();
  });
});
