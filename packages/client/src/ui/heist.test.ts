import { describe, expect, it } from 'vitest';
import { PINS, WIRE_COLORS, pickPosition, pinSpec, shuffleTerminals } from './heist';

const seq = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

describe('the lock-pick', () => {
  it('slides the pick end to end and back', () => {
    expect(pickPosition(0, 1)).toBe(0);
    expect(pickPosition(0.5, 1)).toBe(0.5);
    expect(pickPosition(1, 1)).toBe(1);
    expect(pickPosition(1.5, 1)).toBe(0.5);
    expect(pickPosition(2, 1)).toBe(0);
  });

  it('keeps every sweet spot inside the lock, narrower and faster pin by pin', () => {
    for (const r of [0, 0.5, 0.999]) {
      for (let pin = 0; pin < PINS; pin++) {
        const s = pinSpec(pin, () => r);
        expect(s.center - s.width / 2).toBeGreaterThanOrEqual(0);
        expect(s.center + s.width / 2).toBeLessThanOrEqual(1);
      }
    }
    const first = pinSpec(0, () => 0.5);
    const last = pinSpec(PINS - 1, () => 0.5);
    expect(last.width).toBeLessThan(first.width);
    expect(last.speed).toBeGreaterThan(first.speed);
  });
});

describe('the hot-wire', () => {
  it('shuffles the terminals, never leaving them all lined up', () => {
    // A random source that would keep them in order on the first try.
    const order = shuffleTerminals(seq([0.99, 0.99, 0.99, 0.1, 0.5, 0.7]));
    expect([...order].sort()).toEqual(WIRE_COLORS.map((_, i) => i));
    expect(order.some((v, i) => v !== i)).toBe(true);
  });
});
