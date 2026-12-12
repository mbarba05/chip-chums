import { describe, expect, it } from 'vitest';
import { CASINO_FLOOR, SEAT_REACH, clampToBounds, localPoint } from './layout';
import { isWalkable } from './movement';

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

describe('lounge seats, TVs and watch spots', () => {
  const area = CASINO_FLOOR;
  /** Open floor within reach of a point (sampled on a ring). */
  const reachable = (x: number, z: number) =>
    Array.from({ length: 32 }, (_, i) => (i / 32) * Math.PI * 2).some((a) =>
      isWalkable(area, x + Math.cos(a) * (SEAT_REACH - 0.4), z + Math.sin(a) * (SEAT_REACH - 0.4)),
    );

  it('has unique seat ids, and every seat can be reached from open floor', () => {
    expect(new Set(area.seats.map((s) => s.id)).size).toBe(area.seats.length);
    for (const s of area.seats) expect(reachable(s.x, s.z), s.id).toBe(true);
  });

  it('puts the bar stools in front of the bar counter, facing it', () => {
    const bar = area.stations.find((s) => s.kind === 'bar')!;
    const stools = area.seats.filter((s) => s.kind === 'stool');
    expect(stools).toHaveLength(4);
    for (const s of stools) {
      // Facing the counter means facing the bar's center line.
      const toward = { x: bar.x - s.x, z: bar.z - s.z };
      const facing = { x: Math.sin(s.rotY), z: Math.cos(s.rotY) };
      expect(toward.x * facing.x + toward.z * facing.z).toBeGreaterThan(0);
      expect(Math.hypot(s.x - bar.x, s.z - bar.z)).toBeLessThan(bar.interactRadius);
    }
  });

  it('keeps watch spots on open floor, near a TV they face', () => {
    for (const w of area.watchSpots) {
      expect(isWalkable(area, w.x, w.z), `${w.x},${w.z}`).toBe(true);
      const tv = area.tvs.find((t) => t.id === w.tvId)!;
      const toward = { x: tv.x - w.x, z: tv.z - w.z };
      const facing = { x: Math.sin(w.rotY), z: Math.cos(w.rotY) };
      expect(toward.x * facing.x + toward.z * facing.z).toBeGreaterThan(0);
    }
  });

  it('hangs every TV on a wall, screen facing into the room', () => {
    const { minX, maxX, minZ } = area.bounds;
    for (const tv of area.tvs) {
      const onWall = tv.z < minZ - 0.4 || tv.x < minX - 0.4 || tv.x > maxX + 0.4;
      expect(onWall, tv.id).toBe(true);
      const facing = { x: Math.sin(tv.rotY), z: Math.cos(tv.rotY) };
      expect(facing.x * -tv.x + facing.z * -tv.z, tv.id).toBeGreaterThan(0); // toward the center
    }
  });

  it('turns a point in a station’s own space into area coordinates', () => {
    expect(localPoint({ x: 1, z: 2, rotY: 0 }, 3, 4)).toEqual({ x: 4, z: 6 });
    const p = localPoint({ x: 0, z: 0, rotY: Math.PI / 2 }, 0, 1);
    expect(p.x).toBeCloseTo(1);
    expect(p.z).toBeCloseTo(0);
  });
});
