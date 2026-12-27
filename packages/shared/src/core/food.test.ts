import { describe, expect, it } from 'vitest';
import { FOOD_STALLS, PIER_STALL, bitesOf } from './food';
import { MART_SNACKS } from './mart';

const everything = [...FOOD_STALLS.flatMap((s) => s.menu), ...PIER_STALL.menu, ...MART_SNACKS];

describe('bites', () => {
  it('takes at least three bites to finish anything, and at most eight', () => {
    for (const item of everything) {
      expect(bitesOf(item), item.name).toBeGreaterThanOrEqual(3);
      expect(bitesOf(item), item.name).toBeLessThanOrEqual(8);
    }
  });

  it('takes longer to eat a bigger meal', () => {
    const sorted = [...everything].sort((a, b) => a.sober - b.sober);
    for (let i = 1; i < sorted.length; i++)
      expect(bitesOf(sorted[i]!)).toBeGreaterThanOrEqual(bitesOf(sorted[i - 1]!));
    expect(bitesOf(sorted.at(-1)!)).toBeGreaterThan(bitesOf(sorted[0]!));
  });
});
