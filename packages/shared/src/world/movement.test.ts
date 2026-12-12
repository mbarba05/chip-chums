import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import { CASINO_FLOOR, type AreaLayout } from './layout';
import { WALK_SPEED, isWalkable, stepMovement } from './movement';

const room: AreaLayout = {
  id: 'test',
  name: 'Test',
  bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
  spawn: { x: 0, z: 0, rotY: 0 },
  tables: [],
  stations: [],
  obstacles: [{ x: 0, z: 5, r: 2 }],
  seats: [],
  tvs: [],
  watchSpots: [],
};

describe('isWalkable', () => {
  it('rejects points outside the bounds or inside obstacles', () => {
    expect(isWalkable(room, 0, 0)).toBe(true);
    expect(isWalkable(room, 11, 0)).toBe(false);
    expect(isWalkable(room, 0, 5)).toBe(false);
    expect(isWalkable(room, 0, 2.9)).toBe(true);
  });
});

describe('stepMovement', () => {
  it('moves freely in open space', () => {
    expect(stepMovement(room, 0, 0, 1, -1)).toEqual({ x: 1, z: -1 });
  });

  it('clamps to the walls', () => {
    expect(stepMovement(room, 9.5, 0, 2, 0)).toEqual({ x: 10, z: 0 });
  });

  it('slides around an obstacle instead of entering it', () => {
    // Walking straight at the table from slightly to the side
    const next = stepMovement(room, 0.5, 2.5, 0, 1);
    expect(isWalkable(room, next.x, next.z)).toBe(true);
    expect(next.x).toBeGreaterThan(0.5); // pushed sideways around the edge
  });

  it('always ends on walkable ground across the real casino (fuzz)', () => {
    const rng = createRng('movement-fuzz');
    let { x, z } = CASINO_FLOOR.spawn;
    const step = WALK_SPEED / 15;
    for (let i = 0; i < 20_000; i++) {
      const angle = rng.next() * Math.PI * 2;
      ({ x, z } = stepMovement(CASINO_FLOOR, x, z, Math.cos(angle) * step, Math.sin(angle) * step));
      expect(isWalkable(CASINO_FLOOR, x, z)).toBe(true);
    }
  });
});
