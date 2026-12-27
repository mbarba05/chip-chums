import {
  AIRFIELD_WAY,
  FOUNTAIN,
  HOUSES,
  ROAD,
  SIDE_STREET_AREAS,
  TOWERS,
  MAIN_EAST,
  MAIN_WEST,
  routeTo,
  wayLength,
} from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { LANDMARKS, type Point } from './mapLogic';

const onStreet = (p: Point) =>
  (p.z > ROAD.minZ && p.z < ROAD.maxZ && p.x >= MAIN_WEST && p.x <= MAIN_EAST) ||
  SIDE_STREET_AREAS.some(
    (r) => p.x >= r.minX - 1 && p.x <= r.maxX + 1 && p.z >= r.minZ - 1 && p.z <= r.maxZ + 1,
  );

describe('the way to a waypoint', () => {
  it('keeps to the streets, all the way from the casino to the airfield', () => {
    const way = routeTo({ x: 0, z: 30 }, { x: -60, z: AIRFIELD_WAY.maxZ });
    expect(way.length).toBeGreaterThan(4);
    for (let i = 2; i < way.length - 1; i++) {
      const [a, b] = [way[i - 1]!, way[i]!];
      for (let k = 0; k <= 20; k++)
        expect(onStreet({ x: a.x + ((b.x - a.x) * k) / 20, z: a.z + ((b.z - a.z) * k) / 20 })).toBe(
          true,
        );
    }
  });

  it('gets to every place and every house, by turns that are really turns', () => {
    const places = [...LANDMARKS, ...HOUSES, FOUNTAIN, { x: TOWERS[3]!.minX, z: 310 }];
    for (const to of places)
      for (const from of [
        { x: 0, z: 30 },
        { x: 150, z: 310 },
      ]) {
        const way = routeTo(from, to);
        expect(way[0]).toEqual(from);
        expect(way.at(-1)).toMatchObject({ x: to.x, z: to.z });
        const direct = Math.hypot(to.x - from.x, to.z - from.z);
        expect(wayLength(way)).toBeGreaterThanOrEqual(direct - 0.01);
        expect(wayLength(way)).toBeLessThanOrEqual(direct * 3 + 61);
      }
  });

  it('goes straight there when it is close', () => {
    expect(routeTo({ x: 0, z: 30 }, { x: 10, z: 45 })).toHaveLength(2);
  });
});
