import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import {
  POCKETS,
  WHEEL_ORDER,
  betWins,
  pocketColor,
  settleBets,
  spinWheel,
  validateBet,
  type RouletteBet,
} from './roulette';

describe('wheel layout', () => {
  it('has 18 red, 18 black and one green pocket', () => {
    const colors = Array.from({ length: POCKETS }, (_, n) => pocketColor(n));
    expect(colors.filter((c) => c === 'red')).toHaveLength(18);
    expect(colors.filter((c) => c === 'black')).toHaveLength(18);
    expect(colors.filter((c) => c === 'green')).toHaveLength(1);
  });

  it('wheel order contains every pocket once and alternates colors', () => {
    expect([...WHEEL_ORDER].sort((a, b) => a - b)).toEqual(Array.from({ length: 37 }, (_, i) => i));
    for (let i = 2; i < WHEEL_ORDER.length; i++) {
      expect(pocketColor(WHEEL_ORDER[i]!)).not.toBe(pocketColor(WHEEL_ORDER[i - 1]!));
    }
  });
});

describe('betWins', () => {
  it('resolves outside bets', () => {
    expect(betWins({ type: 'red', amount: 1 }, 1)).toBe(true);
    expect(betWins({ type: 'black', amount: 1 }, 2)).toBe(true);
    expect(betWins({ type: 'odd', amount: 1 }, 35)).toBe(true);
    expect(betWins({ type: 'even', amount: 1 }, 36)).toBe(true);
    expect(betWins({ type: 'low', amount: 1 }, 18)).toBe(true);
    expect(betWins({ type: 'high', amount: 1 }, 19)).toBe(true);
    expect(betWins({ type: 'dozen', index: 2, amount: 1 }, 24)).toBe(true);
    expect(betWins({ type: 'dozen', index: 3, amount: 1 }, 24)).toBe(false);
    expect(betWins({ type: 'column', index: 1, amount: 1 }, 34)).toBe(true);
    expect(betWins({ type: 'column', index: 3, amount: 1 }, 36)).toBe(true);
  });

  it('zero loses every outside bet but pays a straight bet on 0', () => {
    const outside: RouletteBet[] = [
      { type: 'red', amount: 1 },
      { type: 'black', amount: 1 },
      { type: 'odd', amount: 1 },
      { type: 'even', amount: 1 },
      { type: 'low', amount: 1 },
      { type: 'high', amount: 1 },
      { type: 'dozen', index: 1, amount: 1 },
      { type: 'column', index: 1, amount: 1 },
    ];
    for (const bet of outside) expect(betWins(bet, 0)).toBe(false);
    expect(betWins({ type: 'straight', number: 0, amount: 1 }, 0)).toBe(true);
  });
});

describe('settleBets', () => {
  it('returns stake plus winnings at the correct odds', () => {
    const out = settleBets(
      [
        { type: 'straight', number: 17, amount: 10 },
        { type: 'dozen', index: 2, amount: 10 },
        { type: 'black', amount: 10 },
        { type: 'even', amount: 10 },
      ],
      17,
    );
    expect(out.map((o) => o.returned)).toEqual([360, 30, 20, 0]);
  });

  it('every bet type has exactly a 36/37 expected return', () => {
    const bets: RouletteBet[] = [
      { type: 'straight', number: 7, amount: 1 },
      { type: 'red', amount: 1 },
      { type: 'odd', amount: 1 },
      { type: 'high', amount: 1 },
      { type: 'dozen', index: 3, amount: 1 },
      { type: 'column', index: 2, amount: 1 },
    ];
    for (const bet of bets) {
      let returned = 0;
      for (let n = 0; n < POCKETS; n++) returned += settleBets([bet], n)[0]!.returned;
      expect(returned).toBe(36); // 36 chips back for 37 chips staked over all pockets
    }
  });

  it('rejects malformed bets', () => {
    expect(() => validateBet({ type: 'red', amount: 0 })).toThrow();
    expect(() => validateBet({ type: 'red', amount: 2.5 })).toThrow();
    expect(() => validateBet({ type: 'straight', number: 37, amount: 1 })).toThrow();
    expect(() => validateBet({ type: 'dozen', index: 4 as 1, amount: 1 })).toThrow();
  });
});

describe('spinWheel', () => {
  it('lands on every pocket roughly equally often', () => {
    const rng = createRng('wheel');
    const counts = new Array<number>(POCKETS).fill(0);
    const spins = 74_000;
    for (let i = 0; i < spins; i++) counts[spinWheel(rng)]!++;
    for (const c of counts)
      expect(Math.abs(c - spins / POCKETS) / (spins / POCKETS)).toBeLessThan(0.1);
  });
});
