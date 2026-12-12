import { describe, expect, it } from 'vitest';
import { CASINO_FLOOR, clampToBounds } from './layout';

describe('CASINO_FLOOR layout', () => {
  it('has unique table ids', () => {
    const ids = CASINO_FLOOR.tables.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('places every table and the spawn point inside the bounds', () => {
    const { minX, maxX, minZ, maxZ } = CASINO_FLOOR.bounds;
    for (const p of [...CASINO_FLOOR.tables, CASINO_FLOOR.spawn]) {
      expect(p.x).toBeGreaterThanOrEqual(minX);
      expect(p.x).toBeLessThanOrEqual(maxX);
      expect(p.z).toBeGreaterThanOrEqual(minZ);
      expect(p.z).toBeLessThanOrEqual(maxZ);
    }
  });

  it('spawns players in open space', () => {
    const { x, z } = CASINO_FLOOR.spawn;
    for (const o of CASINO_FLOOR.obstacles)
      expect(Math.hypot(x - o.x, z - o.z)).toBeGreaterThan(o.r);
  });

  it('has a table of every game', () => {
    expect(new Set(CASINO_FLOOR.tables.map((t) => t.game))).toEqual(
      new Set(['holdem', 'blackjack', 'roulette', 'slots']),
    );
  });
});

describe('clampToBounds', () => {
  it('keeps points inside the walls', () => {
    expect(clampToBounds(CASINO_FLOOR, 100, -100)).toEqual({ x: 18, z: -14 });
    expect(clampToBounds(CASINO_FLOOR, 1, 2)).toEqual({ x: 1, z: 2 });
  });
});
