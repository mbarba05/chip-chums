import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import { PLINKO_POCKETS, PLINKO_ROWS, playPlinko, pocketOdds, theoreticalRtp } from './plinko';

describe('plinko', () => {
  it('has a pocket for every number of right bounces, the same both sides', () => {
    expect(PLINKO_POCKETS).toHaveLength(PLINKO_ROWS + 1);
    expect([...PLINKO_POCKETS].reverse()).toEqual([...PLINKO_POCKETS]);
    expect(pocketOdds().reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(pocketOdds()[0]).toBe(1 / 4096);
  });

  it('pays back about 96% in the long run', () => {
    expect(theoreticalRtp()).toBeCloseTo(3932.2 / 4096, 10);
    const rng = createRng('plinko-rtp');
    let back = 0;
    for (let i = 0; i < 200_000; i++) back += playPlinko(10, rng).payout;
    expect(back / 2_000_000).toBeGreaterThan(0.92);
    expect(back / 2_000_000).toBeLessThan(1.0);
  });

  it('lands where its bounces take it, and pays whole chips', () => {
    for (let seed = 0; seed < 200; seed++) {
      const r = playPlinko(25, createRng(`drop-${seed}`));
      expect(r.path).toHaveLength(PLINKO_ROWS);
      expect(r.pocket).toBe(r.path.filter((b) => b === 1).length);
      expect(r.multiplier).toBe(PLINKO_POCKETS[r.pocket]);
      expect(r.payout).toBe(Math.floor(25 * r.multiplier + 1e-9));
    }
  });

  it('turns the same seed into the same drop', () => {
    expect(playPlinko(10, createRng('same')).path).toEqual(playPlinko(10, createRng('same')).path);
    expect(() => playPlinko(2.5, createRng('x'))).toThrow();
  });
});
