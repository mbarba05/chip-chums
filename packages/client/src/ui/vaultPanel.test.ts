import { describe, expect, it } from 'vitest';
import { CLOSE_ENOUGH, COMBO, DIAL, dialGap, needleAt, newCombo } from './vaultPanel';

describe('the vault’s dial', () => {
  it('measures the short way round', () => {
    expect(dialGap(98, 3)).toBe(5);
    expect(dialGap(3, 98)).toBe(5);
    expect(dialGap(0, 50)).toBe(50);
  });

  it('gives you something to go on near the number, and nothing far from it', () => {
    expect(needleAt(40, 40)).toBe(1);
    expect(needleAt(95, 5)).toBeGreaterThan(0);
    expect(needleAt(0, 50)).toBe(0);
  });

  it('never puts a number where the dial already is', () => {
    for (let s = 0; s < 200; s++) {
      let n = s;
      const combo = newCombo(() => ((n = (n * 48271 + 11) % 2147483647), n / 2147483647));
      expect(combo).toHaveLength(COMBO);
      let from = 0;
      for (const c of combo) {
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThan(DIAL);
        expect(dialGap(from, c)).toBeGreaterThan(CLOSE_ENOUGH * 5);
        from = c;
      }
    }
  });
});
