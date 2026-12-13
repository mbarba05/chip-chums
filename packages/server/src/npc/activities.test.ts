import {
  CASINO_FLOOR,
  SEAT_REACH,
  isWalkable,
  levelOf,
  roomOf,
  stepMovement,
  type Placement,
} from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_WEIGHTS,
  newRoute,
  nextWaypoint,
  npcMayTakeSeat,
  pickActivity,
  seatApproach,
} from './activities';

describe('NPC activities', () => {
  it('picks every activity, roughly by weight', () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const counts = new Map<string, number>();
    for (let i = 0; i < 10_000; i++) {
      const a = pickActivity(random);
      counts.set(a, (counts.get(a) ?? 0) + 1);
    }
    for (const [activity, weight] of Object.entries(ACTIVITY_WEIGHTS))
      expect((counts.get(activity) ?? 0) / 10_000).toBeCloseTo(weight, 1);
  });

  it('never lets NPCs take the last seat of a kind', () => {
    const stools = CASINO_FLOOR.seats.filter((s) => s.kind === 'stool');
    const none = () => false;
    const occupied = new Set(stools.slice(0, stools.length - 2).map((s) => s.id));
    expect(npcMayTakeSeat(CASINO_FLOOR, stools.at(-2)!, occupied, none)).toBe(true);
    occupied.add(stools.at(-2)!.id);
    expect(npcMayTakeSeat(CASINO_FLOOR, stools.at(-1)!, occupied, none)).toBe(false);
    // A taken seat is never offered.
    expect(npcMayTakeSeat(CASINO_FLOOR, stools[0]!, new Set(), () => true)).toBe(false);
  });

  it('approaches every seat from a walkable spot within reach', () => {
    for (const seat of CASINO_FLOOR.seats) {
      const spot = seatApproach(CASINO_FLOOR, seat, { x: 0, z: 0 });
      expect(spot, seat.id).not.toBeNull();
      expect(isWalkable(CASINO_FLOOR, spot!.x, spot!.z, levelOf(seat))).toBe(true);
      expect(Math.hypot(spot!.x - seat.x, spot!.z - seat.z)).toBeLessThan(SEAT_REACH);
    }
  });
});

describe('nextWaypoint', () => {
  /** Walk like an NPC does: toward each waypoint in small steps, sliding around obstacles. */
  function walkTo(from: Placement, target: Placement, maxSteps = 2000): Placement {
    let at = from;
    const route = newRoute();
    for (let i = 0; i < maxSteps; i++) {
      const w = nextWaypoint(CASINO_FLOOR, at, target, route)!;
      const d = Math.hypot(w.x - at.x, w.z - at.z);
      if (w === target && d < 0.3) break;
      const step = Math.min(d, 0.1);
      if (step < 1e-6) continue;
      at = stepMovement(
        CASINO_FLOOR,
        at.x,
        at.z,
        ((w.x - at.x) / d) * step,
        ((w.z - at.z) / d) * step,
        at.level,
      );
    }
    return at;
  }

  it('finds its way through the doorway into the High Roller Room, and back out', () => {
    const inWing: Placement = { x: 32, z: -2, level: 0 };
    const there = walkTo({ ...CASINO_FLOOR.spawn, level: 0 }, inWing);
    expect(Math.hypot(there.x - inWing.x, there.z - inWing.z)).toBeLessThan(0.3);
    expect(roomOf(CASINO_FLOOR, there.x, there.z)).toBe('high-roller');
    const back = walkTo(there, { x: 0, z: 4, level: 0 });
    expect(roomOf(CASINO_FLOOR, back.x, back.z)).toBe('main');
  });

  it('goes from the High Roller Room up the stairs', () => {
    const up = walkTo({ x: 32, z: -2, level: 0 }, { x: 10, z: 0, level: 1 });
    expect(up.level).toBe(1);
  });
});
