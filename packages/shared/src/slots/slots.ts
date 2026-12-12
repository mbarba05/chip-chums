/**
 * Three-reel slot machine.
 *
 * Each reel is a fixed strip of 21 symbols; a spin picks a uniformly random
 * stop on each reel and only the middle row pays. Because the strips and
 * paytable are plain data, the machine's long-run return to player (RTP)
 * can be computed exactly by enumerating all 21³ = 9,261 outcomes. That's
 * how a real game designer balances a machine, and the tests pin it down.
 *
 * Current tuning: RTP = 8,780 / 9,261 ≈ 94.8%.
 */
import type { Rng } from '../core/rng';

export type SlotSymbol = 'cherry' | 'lemon' | 'bell' | 'star' | 'seven' | 'chum';

/** Symbol counts per reel: cherry 6, lemon 5, bell 4, star 3, seven 2, chum 1. */
export const REEL_STRIP: readonly SlotSymbol[] = [
  'cherry',
  'lemon',
  'bell',
  'cherry',
  'star',
  'lemon',
  'cherry',
  'seven',
  'bell',
  'lemon',
  'cherry',
  'chum',
  'star',
  'bell',
  'lemon',
  'cherry',
  'seven',
  'bell',
  'star',
  'lemon',
  'cherry',
];

/** Payout multiples (total returned per chip bet) for three of a kind. */
export const THREE_OF_A_KIND: Readonly<Record<SlotSymbol, number>> = {
  chum: 300,
  seven: 100,
  star: 40,
  bell: 20,
  lemon: 8,
  cherry: 5,
};

/** Any two cherries on the line return twice the bet. */
export const TWO_CHERRIES = 2;

const PLURAL: Readonly<Record<SlotSymbol, string>> = {
  cherry: 'cherries',
  lemon: 'lemons',
  bell: 'bells',
  star: 'stars',
  seven: 'sevens',
  chum: 'chums',
};

export interface LineResult {
  multiplier: number;
  /** Text for the win banner, or null for no win. */
  label: string | null;
}

export function evaluateLine(line: readonly SlotSymbol[]): LineResult {
  if (line.length !== 3) throw new Error('A pay line has exactly 3 symbols');
  const [a, b, c] = line as [SlotSymbol, SlotSymbol, SlotSymbol];
  if (a === b && b === c) {
    return {
      multiplier: THREE_OF_A_KIND[a],
      label: a === 'chum' ? 'JACKPOT!' : `Three ${PLURAL[a]}!`,
    };
  }
  if (line.filter((s) => s === 'cherry').length === 2) {
    return { multiplier: TWO_CHERRIES, label: 'Two cherries!' };
  }
  return { multiplier: 0, label: null };
}

export interface SlotSpin {
  /** Stop index on each reel. */
  stops: [number, number, number];
  /** The paying middle row. */
  line: [SlotSymbol, SlotSymbol, SlotSymbol];
  /** Visible 3×3 window, rows top to bottom (for rendering). */
  window: [SlotSymbol[], SlotSymbol[], SlotSymbol[]];
}

const symbolAt = (i: number) =>
  REEL_STRIP[((i % REEL_STRIP.length) + REEL_STRIP.length) % REEL_STRIP.length]!;

export function spinReels(rng: Rng): SlotSpin {
  const stops = [0, 1, 2].map(() => rng.int(REEL_STRIP.length)) as [number, number, number];
  const row = (offset: number) => stops.map((s) => symbolAt(s + offset));
  return {
    stops,
    line: row(0) as [SlotSymbol, SlotSymbol, SlotSymbol],
    window: [row(-1), row(0), row(1)],
  };
}

export interface SlotResult extends SlotSpin, LineResult {
  bet: number;
  /** Chips returned to the player (0 on a loss). */
  payout: number;
}

export function playSlots(bet: number, rng: Rng): SlotResult {
  if (!Number.isInteger(bet) || bet <= 0) throw new Error('Bet must be a positive whole number');
  const spin = spinReels(rng);
  const result = evaluateLine(spin.line);
  return { ...spin, ...result, bet, payout: bet * result.multiplier };
}

/** Exact long-run return to player, found by enumerating every possible spin. */
export function theoreticalRtp(): number {
  const n = REEL_STRIP.length;
  let returned = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      for (let k = 0; k < n; k++)
        returned += evaluateLine([symbolAt(i), symbolAt(j), symbolAt(k)]).multiplier;
  return returned / n ** 3;
}
