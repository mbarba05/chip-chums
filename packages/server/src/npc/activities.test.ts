import { CASINO_FLOOR, SEAT_REACH, isWalkable, levelOf } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { ACTIVITY_WEIGHTS, npcMayTakeSeat, pickActivity, seatApproach } from './activities';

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
