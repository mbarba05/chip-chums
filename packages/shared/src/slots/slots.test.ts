import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import { REEL_STRIP, evaluateLine, playSlots, spinReels, theoreticalRtp } from './slots';

describe('reel strip', () => {
  it('has the documented symbol weights', () => {
    const count = (s: string) => REEL_STRIP.filter((x) => x === s).length;
    expect(REEL_STRIP).toHaveLength(21);
    expect([
      count('cherry'),
      count('lemon'),
      count('bell'),
      count('star'),
      count('seven'),
      count('chum'),
    ]).toEqual([6, 5, 4, 3, 2, 1]);
  });
});

describe('evaluateLine', () => {
  it('pays three of a kind from the paytable', () => {
    expect(evaluateLine(['chum', 'chum', 'chum'])).toEqual({ multiplier: 300, label: 'JACKPOT!' });
    expect(evaluateLine(['seven', 'seven', 'seven']).multiplier).toBe(100);
    expect(evaluateLine(['lemon', 'lemon', 'lemon'])).toEqual({
      multiplier: 8,
      label: 'Three lemons!',
    });
    // Irregular plural (this once read "Three cherrys!").
    expect(evaluateLine(['cherry', 'cherry', 'cherry']).label).toBe('Three cherries!');
  });

  it('pays two cherries in any position', () => {
    expect(evaluateLine(['cherry', 'bell', 'cherry']).multiplier).toBe(2);
    expect(evaluateLine(['star', 'cherry', 'cherry']).multiplier).toBe(2);
  });

  it('pays nothing otherwise', () => {
    expect(evaluateLine(['cherry', 'bell', 'star'])).toEqual({ multiplier: 0, label: null });
    expect(evaluateLine(['seven', 'seven', 'chum']).multiplier).toBe(0);
  });
});

describe('spinning', () => {
  it('shows a 3x3 window whose middle row is the pay line', () => {
    const spin = spinReels(createRng('window'));
    expect(spin.window).toHaveLength(3);
    expect(spin.window[1]).toEqual(spin.line);
    spin.stops.forEach((stop, reel) => {
      expect(spin.window[0]![reel]).toBe(REEL_STRIP[(stop + 20) % 21]);
      expect(spin.window[2]![reel]).toBe(REEL_STRIP[(stop + 1) % 21]);
    });
  });

  it('pays bet × multiplier', () => {
    const rng = createRng('payout');
    for (let i = 0; i < 1000; i++) {
      const r = playSlots(5, rng);
      expect(r.payout).toBe(5 * r.multiplier);
    }
  });

  it('rejects invalid bets', () => {
    expect(() => playSlots(0, createRng('x'))).toThrow();
    expect(() => playSlots(1.5, createRng('x'))).toThrow();
  });
});

describe('machine balance', () => {
  it('has an exact RTP of 8780 / 9261 (about 94.8%)', () => {
    expect(theoreticalRtp()).toBeCloseTo(8780 / 9261, 12);
  });

  it('simulated play converges on the theoretical RTP', () => {
    const rng = createRng('simulate');
    let returned = 0;
    const spins = 300_000;
    for (let i = 0; i < spins; i++) returned += playSlots(1, rng).payout;
    expect(Math.abs(returned / spins - theoreticalRtp())).toBeLessThan(0.02);
  });
});
