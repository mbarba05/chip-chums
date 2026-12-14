import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import { WHEEL_SLICES, playWheel, theoreticalRtp } from './wheel';

describe('the prize wheel', () => {
  it('has the 24 slices agreed: mostly small, a few big', () => {
    const count = (m: number) => WHEEL_SLICES.filter((s) => s === m).length;
    expect(WHEEL_SLICES).toHaveLength(24);
    expect([0.1, 0.2, 0.5, 1, 2, 3, 4, 5].map(count)).toEqual([6, 5, 5, 3, 2, 1, 1, 1]);
  });

  it('keeps the big slices apart', () => {
    const n = WHEEL_SLICES.length;
    WHEEL_SLICES.forEach((m, i) => {
      if (m >= 2) expect(WHEEL_SLICES[(i + 1) % n], `slice ${i}`).toBeLessThan(2);
    });
  });

  it('pays back about 96% in the long run', () => {
    expect(theoreticalRtp()).toBeCloseTo(23.1 / 24, 10);
    // And by playing: a million chips' worth of spins land near it.
    const rng = createRng('wheel-rtp');
    let back = 0;
    for (let i = 0; i < 100_000; i++) back += playWheel(10, rng).payout;
    expect(back / 1_000_000).toBeGreaterThan(0.93);
    expect(back / 1_000_000).toBeLessThan(0.99);
  });

  it('pays whole chips, rounded down', () => {
    for (let seed = 0; seed < 200; seed++) {
      const r = playWheel(25, createRng(`round-${seed}`));
      expect(r.multiplier).toBe(WHEEL_SLICES[r.slice]);
      expect(r.payout).toBe(Math.floor(25 * r.multiplier + 1e-9));
      expect(Number.isInteger(r.payout)).toBe(true);
    }
  });

  it('turns the same seed into the same slice', () => {
    expect(playWheel(10, createRng('same')).slice).toBe(playWheel(10, createRng('same')).slice);
    expect(() => playWheel(2.5, createRng('x'))).toThrow();
  });
});
