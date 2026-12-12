import { describe, expect, it } from 'vitest';
import { chipColor, chipValues } from './tableKit';

describe('chipValues', () => {
  it('offers denominations inside the limits, starting at the minimum', () => {
    expect(chipValues({ min: 10, max: 500 })).toEqual([10, 25, 50, 100, 250, 500]);
    expect(chipValues({ min: 1, max: 50 })).toEqual([1, 5, 10, 25, 50]);
  });

  it('includes an odd minimum and caps the count at 6', () => {
    const v = chipValues({ min: 3, max: 5000 });
    expect(v[0]).toBe(3);
    expect(v.at(-1)).toBe(5000);
    expect(v).toHaveLength(6);
    expect([...v].sort((a, b) => a - b)).toEqual(v);
  });

  it('colors bigger chips differently', () => {
    expect(new Set([1, 5, 25, 100, 500, 1000].map(chipColor)).size).toBe(6);
  });
});
