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

  it('gives every table a name and sensible stakes', () => {
    for (const t of CASINO_FLOOR.tables) {
      expect(t.name.length).toBeGreaterThan(0);
      expect(Number.isInteger(t.stakes.minBet)).toBe(true);
      expect(t.stakes.minBet).toBeGreaterThan(0);
      expect(t.stakes.maxBet).toBeGreaterThan(t.stakes.minBet);
    }
  });

  it('offers friendly and high-limit versions of the card games', () => {
    for (const game of ['holdem', 'blackjack'] as const) {
      const mins = CASINO_FLOOR.tables.filter((t) => t.game === game).map((t) => t.stakes.minBet);
      expect(Math.max(...mins)).toBeGreaterThan(Math.min(...mins));
    }
  });

  it('keeps separate tables from overlapping', () => {
    const o = CASINO_FLOOR.obstacles;
    for (let i = 0; i < o.length; i++) {
      for (let j = i + 1; j < o.length; j++) {
        const d = Math.hypot(o[i]!.x - o[j]!.x, o[i]!.z - o[j]!.z);
        const partsOfOneTable = d < 3; // e.g. the two circles of an oval poker table
        if (!partsOfOneTable) expect(d).toBeGreaterThan(o[i]!.r + o[j]!.r);
      }
    }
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
