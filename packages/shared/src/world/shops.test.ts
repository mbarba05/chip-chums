import { describe, expect, it } from 'vitest';
import { FOOD_STALLS, PIER_STALL } from '../core/food';
import {
  CAFE_TABLES,
  CASINO_FLOOR,
  FOOD_COURT,
  GYM_EQUIPMENT,
  SHOP_INTERIORS,
  STOREFRONT_Z,
} from './layout';
import { isWalkable, tryMove, type Placement } from './movement';

/** Walk in small steps through the points; returns where you got to. */
function walk(points: [number, number][]): Placement {
  let at: Placement = { x: points[0]![0], z: points[0]![1], level: 0 };
  for (const [tx, tz] of points.slice(1)) {
    for (let i = 0; i < 400; i++) {
      const d = Math.hypot(tx - at.x, tz - at.z);
      if (d < 0.05) break;
      const step = Math.min(0.2, d);
      const next = tryMove(
        CASINO_FLOOR,
        at,
        at.x + ((tx - at.x) / d) * step,
        at.z + ((tz - at.z) / d) * step,
      );
      if (!next) return at;
      at = next;
    }
  }
  return at;
}

describe('the shops you can go into', () => {
  it('are the salon, the clothing store, the corner mart, the gym and the bank', () => {
    expect(SHOP_INTERIORS.map((s) => s.kind).sort()).toEqual([
      'bank',
      'gym',
      'mart',
      'salon',
      'tailor',
    ]);
  });

  it('has room to stand at every gym machine', () => {
    for (const e of GYM_EQUIPMENT)
      expect(isWalkable(CASINO_FLOOR, e.spot.x, e.spot.z), e.id).toBe(true);
  });

  for (const shop of SHOP_INTERIORS) {
    it(`lets you walk in off the sidewalk to the ${shop.kind}'s counter`, () => {
      const station = CASINO_FLOOR.stations.find((s) => s.kind === shop.kind)!;
      const end = walk([
        [shop.doorX, STOREFRONT_Z - 2],
        [shop.doorX, STOREFRONT_Z + 2],
        [station.x, station.z],
      ]);
      expect(Math.hypot(end.x - station.x, end.z - station.z)).toBeLessThan(0.1);
    });

    it(`keeps the ${shop.kind}'s walls solid beside the door, and you out from behind the counter`, () => {
      // Straight at the shop front, away from the door: stopped at the wall.
      const x = shop.x - 3;
      expect(
        walk([
          [x, STOREFRONT_Z - 2],
          [x, STOREFRONT_Z + 3],
        ]).z,
      ).toBeLessThan(STOREFRONT_Z);
      // Out through the side wall: stopped inside.
      const mid = STOREFRONT_Z + 3;
      expect(
        walk([
          [shop.doorX, STOREFRONT_Z - 2],
          [shop.doorX, mid],
          [shop.x + 8, mid],
        ]).x,
      ).toBeLessThan(shop.room.maxX + 0.01);
      // Round the end of the counter to the worker: blocked.
      const behind = walk([
        [shop.doorX, STOREFRONT_Z - 2],
        [shop.doorX, STOREFRONT_Z + 2],
        [shop.counter.x, shop.counter.z + 1.2],
      ]);
      expect(
        Math.hypot(behind.x - shop.counter.x, behind.z - (shop.counter.z + 1.2)),
      ).toBeGreaterThan(0.6);
    });
  }
});

describe('the food court', () => {
  const stations = CASINO_FLOOR.stations.filter(
    (s) => s.kind === 'food' && s.id !== `food-${PIER_STALL.id}`,
  );

  it('has a stall for every menu, each inside the wing', () => {
    expect(stations.map((s) => s.id).sort()).toEqual(FOOD_STALLS.map((f) => `food-${f.id}`).sort());
    const b = FOOD_COURT.bounds;
    for (const s of stations) {
      expect(s.x).toBeGreaterThan(b.minX);
      expect(s.x).toBeLessThan(b.maxX);
      expect(s.z).toBeGreaterThan(b.minZ);
      expect(s.z).toBeLessThan(b.maxZ);
    }
  });

  it("is through a doorway in the main room's left wall, and every stall can be walked up to", () => {
    const inside: [number, number] = [-24, FOOD_COURT.door.z];
    expect(walk([[-15, FOOD_COURT.door.z], inside]).x).toBeCloseTo(-24);
    for (const s of stations) {
      // Along the aisles between the café tables.
      const aisle: [number, number][] =
        s.x < -42
          ? [
              [-41, -1],
              [-41, s.z],
            ]
          : [
              [-29.75, -1],
              [-29.75, -8],
              [s.x, -8],
            ];
      const at = walk([inside, [-30, -1], ...aisle, [s.x, s.z]]);
      expect(Math.hypot(at.x - s.x, at.z - s.z)).toBeLessThan(s.interactRadius - 0.3);
    }
  });

  it('keeps you out from behind the counters and off the tables', () => {
    for (const s of stations) {
      // Past the counter, where the cook stands.
      const back = {
        x: s.x + (s.x < FOOD_COURT.bounds.minX + 4 ? -2.4 : 0),
        z: s.z + (s.x < FOOD_COURT.bounds.minX + 4 ? 0 : -2.4),
      };
      expect(isWalkable(CASINO_FLOOR, back.x, back.z, 0)).toBe(false);
    }
    for (const t of CAFE_TABLES) expect(isWalkable(CASINO_FLOOR, t.x, t.z, 0)).toBe(false);
  });

  it('has a chair you can reach on every side of every table', () => {
    const chairs = CASINO_FLOOR.seats.filter((s) => s.kind === 'chair');
    expect(chairs).toHaveLength(CAFE_TABLES.length * 4);
    // Room to stand behind each (the chairs themselves are solid).
    for (const c of chairs)
      expect(
        isWalkable(CASINO_FLOOR, c.x - Math.sin(c.rotY) * 0.8, c.z - Math.cos(c.rotY) * 0.8, 0),
        c.id,
      ).toBe(true);
  });
});
