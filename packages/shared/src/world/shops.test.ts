import { describe, expect, it } from 'vitest';
import { CASINO_FLOOR, SHOP_INTERIORS, STOREFRONT_Z } from './layout';
import { tryMove, type Placement } from './movement';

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
  it('are the salon and the clothing store', () => {
    expect(SHOP_INTERIORS.map((s) => s.kind).sort()).toEqual(['salon', 'tailor']);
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
