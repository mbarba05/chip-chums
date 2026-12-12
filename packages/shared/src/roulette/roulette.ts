/**
 * European (single-zero) roulette.
 *
 * Pure functions: `spinWheel` draws a pocket from a seeded Rng and
 * `settleBets` works out what each bet returns. The pocket numbers 0–36 are
 * all equally likely, so every bet has the same expected return of 36/37
 * (a 2.7% house edge). That property is checked exactly in the tests.
 */
import type { Rng } from '../core/rng';

export const POCKETS = 37; // 0–36

export const RED_NUMBERS: ReadonlySet<number> = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

/** Order of pockets around a European wheel, clockwise from 0 (used for the animation). */
export const WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14,
  31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
] as const;

export type RouletteBet =
  | { type: 'straight'; number: number; amount: number }
  | { type: 'red' | 'black' | 'odd' | 'even' | 'low' | 'high'; amount: number }
  | { type: 'dozen' | 'column'; index: 1 | 2 | 3; amount: number };

export type PocketColor = 'green' | 'red' | 'black';

export function pocketColor(n: number): PocketColor {
  if (n === 0) return 'green';
  return RED_NUMBERS.has(n) ? 'red' : 'black';
}

/** Profit multiple for a winning bet ("35 to 1" → 35). */
export function payoutMultiple(bet: RouletteBet): number {
  switch (bet.type) {
    case 'straight':
      return 35;
    case 'dozen':
    case 'column':
      return 2;
    default:
      return 1;
  }
}

export function betWins(bet: RouletteBet, n: number): boolean {
  if (bet.type === 'straight') return n === bet.number;
  if (n === 0) return false; // zero loses every outside bet
  switch (bet.type) {
    case 'red':
      return RED_NUMBERS.has(n);
    case 'black':
      return !RED_NUMBERS.has(n);
    case 'odd':
      return n % 2 === 1;
    case 'even':
      return n % 2 === 0;
    case 'low':
      return n <= 18;
    case 'high':
      return n >= 19;
    case 'dozen':
      return Math.ceil(n / 12) === bet.index;
    case 'column':
      return ((n - 1) % 3) + 1 === bet.index;
  }
}

/** Throws if a bet is malformed (the server runs this on every client bet). */
export function validateBet(bet: RouletteBet): void {
  if (!Number.isInteger(bet.amount) || bet.amount <= 0) {
    throw new Error('Bet amount must be a positive whole number');
  }
  if (
    bet.type === 'straight' &&
    !(Number.isInteger(bet.number) && bet.number >= 0 && bet.number < POCKETS)
  ) {
    throw new Error('Straight bets must be on a number from 0 to 36');
  }
  if ((bet.type === 'dozen' || bet.type === 'column') && ![1, 2, 3].includes(bet.index)) {
    throw new Error('Dozen and column bets need an index of 1, 2 or 3');
  }
}

export function spinWheel(rng: Rng): number {
  return rng.int(POCKETS);
}

export interface BetOutcome {
  bet: RouletteBet;
  won: boolean;
  /** Chips handed back: stake plus winnings, or 0 if the bet lost. */
  returned: number;
}

export function settleBets(bets: readonly RouletteBet[], n: number): BetOutcome[] {
  return bets.map((bet) => {
    validateBet(bet);
    const won = betWins(bet, n);
    return { bet, won, returned: won ? bet.amount * (payoutMultiple(bet) + 1) : 0 };
  });
}
