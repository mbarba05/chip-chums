import { CASINO_FLOOR, isWalkable } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { clearLine, findPath } from './pathfinding';

const area = CASINO_FLOOR;

/** Every leg of a route is a clear straight walk, and it ends at the goal. */
function expectWalkable(
  from: { x: number; z: number },
  route: Array<{ x: number; z: number }> | null,
  to: { x: number; z: number },
  level = 0,
) {
  expect(route).not.toBeNull();
  let at = from;
  for (const p of route!) {
    expect(clearLine(area, level, at, p), `${at.x},${at.z} -> ${p.x},${p.z}`).toBe(true);
    at = p;
  }
  expect(at).toEqual(to);
}

describe('findPath', () => {
  it('walks straight when nothing is in the way', () => {
    expect(findPath(area, 0, { x: 0, z: 9 }, { x: 0, z: 2 })).toEqual([{ x: 0, z: 2 }]);
  });

  it('gets out of the pocket behind the roulette table where NPCs used to get stuck', () => {
    const from = { x: 9, z: -3.6 };
    const to = { x: 32, z: -2 }; // in the High Roller Room
    expect(clearLine(area, 0, from, to)).toBe(false);
    expectWalkable(from, findPath(area, 0, from, to), to);
  });

  it('goes around tables, not through them', () => {
    const from = { x: 0, z: -2.5 }; // in front of Friendly Hold'em
    const to = { x: 0, z: -11 }; // behind it
    const route = findPath(area, 0, from, to);
    expectWalkable(from, route, to);
    expect(route!.length).toBeGreaterThan(1);
  });

  it('goes out the front doors to the street', () => {
    const from = { x: -10, z: 10 };
    const to = { x: 10, z: 20 };
    expectWalkable(from, findPath(area, 0, from, to), to);
  });

  it('finds no way onto a table', () => {
    expect(isWalkable(area, 11, -2)).toBe(false);
    expect(findPath(area, 0, { x: 0, z: 9 }, { x: 11, z: -2 })).toBeNull();
  });
});
