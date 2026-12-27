import { describe, expect, it } from 'vitest';
import { isWalkable } from '../index';
import { BIG_WHEEL, CASINO_FLOOR } from './layout';
import {
  CABIN_DROP,
  GOLD,
  GOLD_SPOTS,
  RINGS,
  RING_ROWS,
  RING_SPOT,
  RING_STALL,
  WHEEL_CABINS,
  WHEEL_GATE,
  WHEEL_TURN_MS,
  boardingSeat,
  meterAt,
  onWheel,
  powerFor,
  ringBottles,
  ringed,
  wheelSeat,
} from './pier';

describe('the big wheel', () => {
  it('has somewhere to get on, clear of its legs', () => {
    expect(isWalkable(CASINO_FLOOR, WHEEL_GATE.x, WHEEL_GATE.z)).toBe(true);
  });

  it('always has a cabin near the ground, and a wait when that’s full', () => {
    for (let t = 0; t < WHEEL_TURN_MS; t += 700) {
      const first = boardingSeat(t, () => false)!;
      expect(wheelSeat(first, t)!.y).toBeLessThan(2.6);
      // A friend gets in beside you.
      const second = boardingSeat(t, (id) => id === first)!;
      expect(second.split('-')[1]).toBe(first.split('-')[1]);
      expect(second).not.toBe(first);
      expect(boardingSeat(t, () => true)).toBeNull();
    }
  });

  it('takes you up over the top and back down', () => {
    const seat = boardingSeat(0, () => false)!;
    const heights = Array.from(
      { length: 90 },
      (_, i) => wheelSeat(seat, (i / 90) * WHEEL_TURN_MS)!.y,
    );
    expect(Math.min(...heights)).toBeGreaterThan(0.5);
    expect(Math.max(...heights)).toBeGreaterThan(BIG_WHEEL.r * 2);
    expect(Math.max(...heights)).toBeLessThan(BIG_WHEEL.r * 2 + CABIN_DROP);
  });

  it('knows its own seats', () => {
    expect(onWheel('wheel-3-1')).toBe(true);
    expect(onWheel('stool-3')).toBe(false);
    expect(wheelSeat(`wheel-${WHEEL_CABINS}-0`, 0)).toBeNull();
    expect(wheelSeat('wheel-1-2', 0)).toBeNull();
  });
});

describe('the ring toss', () => {
  it('has room to stand at the counter, which is solid', () => {
    expect(isWalkable(CASINO_FLOOR, RING_SPOT.x, RING_SPOT.z)).toBe(true);
    expect(isWalkable(CASINO_FLOOR, RING_STALL.x, RING_STALL.front + 1)).toBe(false);
  });

  it('can ring every bottle, one at a time, wherever the gold one is', () => {
    for (const gold of GOLD_SPOTS)
      ringBottles(gold).forEach((b, i) => {
        const [aim, power] = [b.u / 1.7, powerFor(b.d)];
        expect(ringed(aim, power, gold, new Set())).toBe(i);
        expect(ringed(aim, power, gold, new Set([i]))).toBeNull();
        expect(power).toBeGreaterThan(0.1);
        expect(power).toBeLessThan(0.95);
      });
    expect(ringBottles(0)).toHaveLength(GOLD + 1);
  });

  it('gets harder further back, and is never a sure thing', () => {
    const windows = RING_ROWS.map((r) => powerFor(r.d + r.near) - powerFor(r.d - r.near));
    expect(windows[0]).toBeGreaterThan(windows[1]!);
    expect(windows[1]).toBeGreaterThan(windows[2]!);
    expect(windows[0]! * RINGS).toBeLessThan(1);
  });

  it('runs the meter up and back down', () => {
    expect(meterAt(0)).toBe(0);
    expect(meterAt(850)).toBeCloseTo(1);
    expect(meterAt(1275)).toBeCloseTo(0.5);
    expect(meterAt(1700)).toBeCloseTo(0);
  });
});
