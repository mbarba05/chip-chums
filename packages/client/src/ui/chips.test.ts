import { describe, expect, it } from 'vitest';
import { DENOMINATIONS, chipBreakdown, chipColor, denominationOf } from './chips';

describe('chips', () => {
  it('gives every denomination its own color (25 and 50 differ, so do 100 and 250)', () => {
    expect(new Set(DENOMINATIONS.map(chipColor)).size).toBe(DENOMINATIONS.length);
    expect(chipColor(25)).not.toBe(chipColor(50));
    expect(chipColor(100)).not.toBe(chipColor(250));
  });

  it('colors an odd amount like the chip below it', () => {
    expect(denominationOf(20)).toBe(10);
    expect(chipColor(75)).toBe(chipColor(50));
  });

  it('breaks an amount into chips, biggest first', () => {
    expect(chipBreakdown(385)).toEqual([250, 100, 25, 10]);
    expect(chipBreakdown(60)).toEqual([50, 10]);
    expect(chipBreakdown(0)).toEqual([]);
    expect(chipBreakdown(4)).toEqual([1, 1, 1, 1]);
  });

  it('caps a stack, leaving off the smallest chips', () => {
    expect(chipBreakdown(99, 5)).toEqual([50, 25, 10, 10, 1]);
  });
});
