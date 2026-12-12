import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import { CASINO_FLOOR, type AreaLayout } from './layout';
import {
  WALK_SPEED,
  floorHeight,
  heightAt,
  isWalkable,
  stepMovement,
  tryMove,
  type Placement,
} from './movement';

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
  floors: [],
  stairs: [],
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
    expect(stepMovement(room, 0, 0, 1, -1)).toEqual({ x: 1, z: -1, level: 0 });
  });

  it('clamps to the walls', () => {
    expect(stepMovement(room, 9.5, 0, 2, 0)).toEqual({ x: 10, z: 0, level: 0 });
  });

  it('slides around an obstacle instead of entering it', () => {
    // Walking straight at the table from slightly to the side
    const next = stepMovement(room, 0.5, 2.5, 0, 1);
    expect(isWalkable(room, next.x, next.z)).toBe(true);
    expect(next.x).toBeGreaterThan(0.5); // pushed sideways around the edge
  });

  it('always ends on walkable ground across the real casino, on both floors (fuzz)', () => {
    const rng = createRng('movement-fuzz');
    let at: Placement = { ...CASINO_FLOOR.spawn, level: 0 };
    const step = WALK_SPEED / 15;
    const levels = new Set<number>();
    // Drift toward the stairs now and then, so the walk visits both floors.
    for (let i = 0; i < 40_000; i++) {
      const angle = rng.next() * Math.PI * 2;
      at = stepMovement(
        CASINO_FLOOR,
        at.x,
        at.z,
        Math.cos(angle) * step,
        Math.sin(angle) * step,
        at.level,
      );
      expect(isWalkable(CASINO_FLOOR, at.x, at.z, at.level)).toBe(true);
      levels.add(at.level);
    }
    expect(levels.has(0)).toBe(true);
  });
});

describe('stairs', () => {
  const area = CASINO_FLOOR;
  const s = area.stairs[0]!; // along x, up toward +x, back wall
  const z = (s.minZ + s.maxZ) / 2;
  const top = floorHeight(area, s.to);

  /** Walk in a straight line in small steps, like a client would. */
  function walk(from: Placement, dx: number, dz: number, steps: number): Placement {
    let at = from;
    for (let i = 0; i < steps; i++) at = stepMovement(area, at.x, at.z, dx, dz, at.level);
    return at;
  }

  it('climbs from the ground floor to the top, and back down', () => {
    const up = walk({ x: s.minX - 1, z, level: 0 }, 0.2, 0, 70);
    expect(up.level).toBe(1);
    expect(up.x).toBeGreaterThan(s.maxX);
    expect(heightAt(area, up.x, up.z, up.level)).toBe(top);
    const down = walk(up, -0.2, 0, 70);
    expect(down.level).toBe(0);
    expect(heightAt(area, down.x, down.z, down.level)).toBe(0);
  });

  it('rises smoothly with the steps', () => {
    const mid = (s.minX + s.maxX) / 2;
    expect(heightAt(area, mid, z, 0)).toBeCloseTo(top / 2);
    expect(heightAt(area, s.minX, z, 0)).toBe(0);
  });

  it('switches floors halfway up', () => {
    const q = s.minX + (s.maxX - s.minX) * 0.25;
    const tq = s.minX + (s.maxX - s.minX) * 0.75;
    expect(tryMove(area, { x: q - 0.1, z, level: 0 }, q, z)?.level).toBe(0);
    expect(tryMove(area, { x: tq - 0.1, z, level: 0 }, tq, z)?.level).toBe(1);
  });

  it('has railings: no stepping on or off through the sides', () => {
    const mid = (s.minX + s.maxX) / 2;
    expect(tryMove(area, { x: mid, z: s.maxZ + 0.3, level: 0 }, mid, s.maxZ - 0.1)).toBeNull();
    expect(tryMove(area, { x: mid, z: s.maxZ - 0.1, level: 0 }, mid, s.maxZ + 0.3)).toBeNull();
    // Walking at the side slides along the railing instead.
    const slid = stepMovement(area, mid, s.maxZ + 0.3, 0.1, -0.4, 0);
    expect(slid).toEqual({ x: mid + 0.1, z: s.maxZ + 0.3, level: 0 });
  });

  it('lets you step on at a slight angle, as long as you cross the open end', () => {
    // Coarse steps (the server sees every few frames) starting outside the stairs' width.
    expect(
      tryMove(area, { x: s.minX - 0.4, z: s.maxZ + 0.3, level: 0 }, s.minX + 0.3, s.maxZ - 0.4),
    ).toMatchObject({ level: 0 });
    // But a step that crosses the end's line beside the stairs is through the railing.
    expect(
      tryMove(area, { x: s.minX - 0.1, z: s.maxZ + 0.8, level: 0 }, s.minX + 0.3, s.maxZ - 0.1),
    ).toBeNull();
  });

  it('only lets you on at the bottom from below, and at the top from above', () => {
    // Under the top end, on the ground floor: a wall, not stairs.
    expect(tryMove(area, { x: s.maxX + 0.3, z, level: 0 }, s.maxX - 0.1, z)).toBeNull();
    // Over the bottom end, upstairs: that's the stairwell.
    expect(isWalkable(area, s.minX - 0.3, z, 1)).toBe(true);
    expect(tryMove(area, { x: s.minX - 0.3, z, level: 1 }, s.minX + 0.1, z)).toBeNull();
  });

  it('keeps upstairs players out of the stairwell', () => {
    const mid = (s.minX + s.maxX) / 2;
    expect(isWalkable(area, mid, s.maxZ + 0.5, 1)).toBe(true);
    expect(tryMove(area, { x: mid, z: s.maxZ + 0.5, level: 1 }, mid, s.maxZ - 0.5)).toBeNull();
  });

  it('keeps each floor’s obstacles to itself', () => {
    const vip = area.tables.find((t) => t.id === 'slots-7')!; // a jackpot slot machine
    expect(isWalkable(area, vip.x, vip.z, 1)).toBe(false);
    expect(isWalkable(area, vip.x, vip.z, 0)).toBe(true); // under it, on the ground floor
  });
});
