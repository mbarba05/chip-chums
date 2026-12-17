import { SHOP_INTERIORS } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { MAX_HEIGHT, MIN_HEIGHT, fittingShot, fittingSpot } from './fittingRoom';

describe.each(SHOP_INTERIORS.map((s) => [s.kind, s] as const))(
  'the %s fitting spot',
  (_k, shop) => {
    const spot = fittingSpot(shop);
    const { room } = shop;

    it('is on open floor in the room, clear of the furniture and the counter', () => {
      expect(spot.x).toBeGreaterThan(room.minX + 0.6);
      expect(spot.x).toBeLessThan(room.maxX - 0.6);
      expect(spot.z).toBeGreaterThan(room.minZ + 0.6);
      expect(spot.z).toBeLessThan(shop.counter.z - 1.5);
      for (const o of shop.obstacles)
        expect(Math.hypot(o.x - spot.x, o.z - spot.z)).toBeGreaterThan(o.r + 0.6);
    });

    it.each(['full', 'face'] as const)(
      'keeps the %s camera in the room, out of the racks',
      (view) => {
        for (const height of [MIN_HEIGHT, 1.9, MAX_HEIGHT]) {
          const { position } = fittingShot({ ...spot, y: 0 }, height, view);
          expect(position.x).toBeGreaterThan(room.minX);
          expect(position.x).toBeLessThan(room.maxX);
          expect(position.z).toBeGreaterThan(room.minZ);
          for (const o of shop.obstacles)
            expect(Math.hypot(o.x - position.x, o.z - position.z)).toBeGreaterThan(o.r + 0.4);
        }
      },
    );
  },
);
