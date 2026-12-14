/**
 * The Prize Wheel: pay to spin a big wheel of 24 slices, and win back your
 * bet times the slice it stops on.
 *
 * Most slices pay back less than you put in (×0.1, ×0.2, ×0.5), three give
 * your bet back, and a few pay more, up to ×5. Every slice is equally likely,
 * so the return to player is just the average of the slices:
 * (6×0.1 + 5×0.2 + 5×0.5 + 3×1 + 2×2 + 3 + 4 + 5) / 24 = 23.1 / 24 ≈ 96.3%.
 * Payouts are whole chips, rounded down.
 */
import type { Rng } from '../core/rng';

/** The slices in order round the wheel, as multiples of the bet; big ones spread apart. */
export const WHEEL_SLICES: readonly number[] = [
  5, 0.1, 0.5, 0.2, 1, 0.1, 2, 0.2, 0.5, 0.1, 3, 0.2, 0.5, 0.1, 1, 0.2, 4, 0.1, 0.5, 2, 0.2, 0.1, 1,
  0.5,
];

/** How long the wheel turns before it stops: no new spin till then. */
export const WHEEL_SPIN_MS = 5000;

/** The text on a slice. */
export const sliceLabel = (multiplier: number): string => `×${multiplier}`;

export interface WheelResult {
  bet: number;
  /** The slice it stopped on (an index into WHEEL_SLICES). */
  slice: number;
  multiplier: number;
  /** Chips back (bet × multiplier, rounded down). */
  payout: number;
}

/** Which slice the wheel stops on. */
export function spinWheel(rng: Rng): number {
  return rng.int(WHEEL_SLICES.length);
}

export function playWheel(bet: number, rng: Rng): WheelResult {
  if (!Number.isInteger(bet) || bet <= 0) throw new Error('Bet must be a positive whole number');
  const slice = spinWheel(rng);
  const multiplier = WHEEL_SLICES[slice]!;
  return { bet, slice, multiplier, payout: Math.floor(bet * multiplier + 1e-9) };
}

/** Exact long-run return to player (before rounding payouts down). */
export function theoreticalRtp(): number {
  return WHEEL_SLICES.reduce((sum, m) => sum + m, 0) / WHEEL_SLICES.length;
}
