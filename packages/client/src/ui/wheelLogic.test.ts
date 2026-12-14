import { wheel } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { STEP, WHEEL_TURN_MS, angleAt, clickTimes, targetAngle } from './wheelLogic';

/** The slice under the pointer when the wheel has turned by `angle`. */
const under = (angle: number) => {
  const n = wheel.WHEEL_SLICES.length;
  return ((Math.round(-angle / STEP) % n) + n) % n;
};

describe('the prize wheel’s motion', () => {
  it('stops with the result under the pointer, whatever it started from', () => {
    for (const from of [0, 1.234, -5, 40])
      for (let slice = 0; slice < 24; slice++) {
        const to = targetAngle(from, slice);
        expect(to).toBeGreaterThan(from + 4 * Math.PI * 2 - 1e-9);
        expect(under(angleAt(from, to, WHEEL_TURN_MS))).toBe(slice);
      }
  });

  it('starts fast and slows to a stop', () => {
    const to = targetAngle(0, 7);
    const early = angleAt(0, to, 500) - angleAt(0, to, 0);
    const late = angleAt(0, to, WHEEL_TURN_MS) - angleAt(0, to, WHEEL_TURN_MS - 500);
    expect(early).toBeGreaterThan(late * 10);
    expect(angleAt(0, to, WHEEL_TURN_MS + 1000)).toBe(to);
  });

  it('clicks once per peg, further and further apart', () => {
    const ticks = clickTimes(targetAngle(0, 3));
    expect(ticks.length).toBe(Math.floor(targetAngle(0, 3) / STEP));
    expect(ticks.at(-1)! - ticks.at(-2)!).toBeGreaterThan(ticks[1]! - ticks[0]!);
    expect(ticks.at(-1)).toBeLessThanOrEqual(WHEEL_TURN_MS);
  });
});
