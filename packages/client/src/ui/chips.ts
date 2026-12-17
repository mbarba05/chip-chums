/**
 * Chips by value: every denomination its own color, like real casino chips, so you can
 * read a stack on the felt at a glance. Shared by the chip picker and the chips on the
 * tables (pure: no DOM, no three.js).
 */

/** The chips there are, smallest first. */
export const DENOMINATIONS = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000] as const;

/** Each denomination's color: no two alike. */
export const CHIP_COLORS: Record<(typeof DENOMINATIONS)[number], string> = {
  1: '#f2f2f2', // white
  5: '#e8404f', // red
  10: '#4b8bff', // blue
  25: '#2fae64', // green
  50: '#ff8a1f', // orange
  100: '#2a1838', // black
  250: '#ff6fb5', // pink
  500: '#8e5bd6', // purple
  1000: '#ffc83d', // yellow
  2500: '#2ec4b6', // teal
  5000: '#9a5a32', // brown
};

/** The biggest denomination no bigger than a value (an odd table minimum uses the chip below it). */
export function denominationOf(value: number): (typeof DENOMINATIONS)[number] {
  let pick: (typeof DENOMINATIONS)[number] = DENOMINATIONS[0];
  for (const d of DENOMINATIONS) if (d <= value) pick = d;
  return pick;
}

/** The color of a chip of this value. */
export function chipColor(value: number): string {
  return CHIP_COLORS[denominationOf(value)];
}

/**
 * The chips that make up an amount, biggest first (as a dealer stacks them, the big ones at
 * the bottom), at most `most` of them: past that the smallest are left off the stack.
 */
export function chipBreakdown(amount: number, most = 12): number[] {
  const out: number[] = [];
  let left = Math.max(0, Math.floor(amount));
  for (let i = DENOMINATIONS.length - 1; i >= 0 && left > 0; i--) {
    const d = DENOMINATIONS[i]!;
    while (left >= d && out.length < most) {
      out.push(d);
      left -= d;
    }
  }
  return out;
}
