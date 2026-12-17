/**
 * Plinko: drop a chip in at the top of a tall board of pegs. At each of the
 * 12 rows it bounces left or right, even odds, and it lands in one of the 13
 * pockets along the bottom, each paying your bet times its multiplier.
 *
 * The pocket is the number of bounces to the right, so the middle pockets are
 * common and the edges rare (1 drop in 4096 lands in each corner). The edges
 * pay big and the middle pays back less than you put in. The return to player
 * is the multipliers weighted by those odds (C(12, k) / 4096 for pocket k):
 * 3932.2 / 4096 ≈ 96.0%. Payouts are whole chips, rounded down.
 */
import type { Rng } from '../core/rng';

/** Rows of pegs: bounces a chip makes on its way down. */
export const PLINKO_ROWS = 12;

/** The pockets left to right, as multiples of the bet: big at the edges, small in the middle. */
export const PLINKO_POCKETS: readonly number[] = [
  50, 12, 4, 1.8, 1.1, 0.6, 0.2, 0.6, 1.1, 1.8, 4, 12, 50,
];

/** How long a chip takes to fall (the screen and the board animate it for this long). */
export const PLINKO_DROP_MS = 2600;
/** Chips can be dropped this often: several can be falling at once. */
export const PLINKO_GAP_MS = 350;
/** How many recent drops a board remembers (and shows). */
export const PLINKO_RECENT = 10;

/** The text in a pocket. */
export const pocketLabel = (multiplier: number): string => `×${multiplier}`;

export interface PlinkoResult {
  bet: number;
  /** Each row's bounce, top to bottom: 0 left, 1 right. */
  path: number[];
  /** The pocket it landed in (an index into PLINKO_POCKETS: the number of rights). */
  pocket: number;
  multiplier: number;
  /** Chips back (bet × multiplier, rounded down). */
  payout: number;
}

/** The way down: one even bounce per row. */
export function dropPath(rng: Rng): number[] {
  return Array.from({ length: PLINKO_ROWS }, () => rng.int(2));
}

export function playPlinko(bet: number, rng: Rng): PlinkoResult {
  if (!Number.isInteger(bet) || bet <= 0) throw new Error('Bet must be a positive whole number');
  const path = dropPath(rng);
  const pocket = path.reduce((a, b) => a + b, 0);
  const multiplier = PLINKO_POCKETS[pocket]!;
  return { bet, path, pocket, multiplier, payout: Math.floor(bet * multiplier + 1e-9) };
}

/** How likely each pocket is: C(rows, k) / 2^rows. */
export function pocketOdds(): number[] {
  const odds: number[] = [];
  let c = 1;
  for (let k = 0; k <= PLINKO_ROWS; k++) {
    odds.push(c / 2 ** PLINKO_ROWS);
    c = (c * (PLINKO_ROWS - k)) / (k + 1);
  }
  return odds;
}

/** Exact long-run return to player (before rounding payouts down). */
export function theoreticalRtp(): number {
  return pocketOdds().reduce((sum, p, k) => sum + p * PLINKO_POCKETS[k]!, 0);
}
