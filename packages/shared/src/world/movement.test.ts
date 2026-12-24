import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import {
  CASINO_FLOOR,
  STREET_LAMPS,
  TOWN_BENCHES,
  isIndoors,
  localPoint,
  type AreaLayout,
} from './layout';
import {
  WALK_SPEED,
  floorHeight,
  heightAt,
  isWalkable,
  stepMovement,
  tryMove,
  type Placement,
  BODY_RADIUS,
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
    const at = stepMovement(room, 0, 0, 1, -1);
    expect(at.x).toBeCloseTo(1);
    expect(at.z).toBeCloseTo(-1);
  });

  it('never hops over anything, however long the step (super speed, a slow computer)', () => {
    const lamp = STREET_LAMPS.find((l) => l.x === 42 && l.z < 24)!;
    for (const long of [0.4, 0.8, 1.5, 3])
      for (let start = 0; start < long; start += 0.2) {
        let at = { x: lamp.x - 4 - start, z: lamp.z, level: 0 };
        // Straight at the middle of the post: you stop at it.
        for (let i = 0; i < 40; i++) at = stepMovement(CASINO_FLOOR, at.x, at.z, long, 0);
        expect(at.x).toBeLessThan(lamp.x - 0.7);
        expect(at.x).toBeGreaterThan(lamp.x - 1.2);
      }
  });

  it('keeps you out of every bench in town: its seat, back and arms', () => {
    for (const b of TOWN_BENCHES)
      for (let lx = -1.35; lx <= 1.35; lx += 0.15)
        for (let lz = -0.6; lz <= 0.45; lz += 0.15) {
          const p = localPoint(b.origin, lx, lz);
          expect(isWalkable(CASINO_FLOOR, p.x, p.z), `${lx} ${lz}`).toBe(false);
        }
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
    // Gather any step that ends off the floor and check once (an expect a step is slow).
    const stray: string[] = [];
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
      if (!isWalkable(CASINO_FLOOR, at.x, at.z, at.level))
        stray.push(`${i}: ${at.x.toFixed(2)},${at.z.toFixed(2)} L${at.level}`);
      levels.add(at.level);
    }
    expect(stray).toEqual([]);
    expect(levels.has(0)).toBe(true);
  }, 20_000);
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
    expect(tryMove(area, { x: mid, z: s.maxZ + 0.5, level: 0 }, mid, s.maxZ - 0.5)).toBeNull();
    expect(tryMove(area, { x: mid, z: s.maxZ - 0.5, level: 0 }, mid, s.maxZ + 0.5)).toBeNull();
    // Walking at the side slides along the railing instead.
    const slid = stepMovement(area, mid, s.maxZ + 0.5, 0.1, -0.4, 0);
    expect(slid).toEqual({ x: mid + 0.1, z: s.maxZ + 0.5, level: 0 });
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
    expect(isWalkable(area, s.minX - 0.5, z, 1)).toBe(true);
    expect(tryMove(area, { x: s.minX - 0.5, z, level: 1 }, s.minX + 0.1, z)).toBeNull();
  });

  it('keeps a body’s width from railings, but not across the stairs’ open ends', () => {
    const mid = (s.minX + s.maxX) / 2;
    const z = (s.minZ + s.maxZ) / 2;
    // Beside the stairs downstairs, and at the stairwell's rail upstairs.
    expect(isWalkable(area, mid, s.maxZ + BODY_RADIUS - 0.05, 0)).toBe(false);
    expect(isWalkable(area, mid, s.maxZ + BODY_RADIUS + 0.05, 0)).toBe(true);
    expect(isWalkable(area, mid, s.maxZ + BODY_RADIUS - 0.05, 1)).toBe(false);
    // On the stairs, not right against their side railings.
    expect(tryMove(area, { x: mid, z, level: 0 }, mid + 0.2, s.maxZ - 0.1)).toBeNull();
    // Stepping on at the bottom and off at the top still work.
    const on = tryMove(area, { x: s.minX - 0.3, z, level: 0 }, s.minX + 0.2, z);
    expect(on).toMatchObject({ level: 0 });
    const off = tryMove(area, { x: s.maxX - 0.2, z, level: 1 }, s.maxX + 0.2, z);
    expect(off).toMatchObject({ level: 1 });
    expect(stepMovement(area, s.maxX + 0.2, z, 0.3, 0, 1)).toMatchObject({
      x: expect.closeTo(s.maxX + 0.5) as number,
    });
  });

  it('keeps upstairs players out of the stairwell', () => {
    const mid = (s.minX + s.maxX) / 2;
    expect(isWalkable(area, mid, s.maxZ + 0.5, 1)).toBe(true);
    expect(tryMove(area, { x: mid, z: s.maxZ + 0.5, level: 1 }, mid, s.maxZ - 0.5)).toBeNull();
  });

  it('keeps each floor’s obstacles to itself', () => {
    // An upstairs couch blocks the floor up there, not the ground floor under it.
    const couch = area.obstacles.find((o) => o.level === 1 && isWalkable(area, o.x, o.z, 0))!;
    expect(couch).toBeDefined();
    expect(isWalkable(area, couch.x, couch.z, 1)).toBe(false);
  });
});

describe('the front door and the street', () => {
  const area = CASINO_FLOOR;
  const door = area.frontDoor!;
  const wallZ = area.bounds.maxZ + 1;

  /** Walk in a straight line in small steps, like a client would. */
  function walk(from: Placement, dx: number, dz: number, steps: number): Placement {
    let at = from;
    for (let i = 0; i < steps; i++) at = stepMovement(area, at.x, at.z, dx, dz, at.level);
    return at;
  }

  it('walks out through the doors onto the street, and back in', () => {
    const out = walk({ x: door.x, z: 10, level: 0 }, 0, 0.2, 60);
    expect(out.z).toBeGreaterThan(wallZ + 3);
    expect(isIndoors(area, out.x, out.z)).toBe(false);
    const back = walk(out, 0, -0.2, 60);
    expect(isIndoors(area, back.x, back.z)).toBe(true);
  });

  it('stops at the front wall beside the doors, flush against it', () => {
    const stopped = walk({ x: -10, z: 10, level: 0 }, 0, 0.2, 60);
    expect(stopped.z).toBeCloseTo(area.bounds.maxZ, 5);
    const outside = walk({ x: -10, z: 25, level: 0 }, 0, -0.2, 60);
    expect(outside.z).toBeGreaterThan(wallZ);
  });

  it('refuses a long step that hops through the wall', () => {
    expect(tryMove(area, { x: -10, z: 13.9, level: 0 }, -10, 16.2)).toBeNull();
    // The same distance through the doorway is fine.
    expect(tryMove(area, { x: door.x, z: 13.9, level: 0 }, door.x, 16.2)).not.toBeNull();
  });

  it('lets a step clip the corner where the doorway meets the room', () => {
    expect(
      tryMove(area, { x: door.x + 2.6, z: 13.9, level: 0 }, door.x + 1.8, 14.4),
    ).not.toBeNull();
  });

  it('keeps the upstairs inside: there is no floor over the street', () => {
    expect(isWalkable(area, 0, 20, 0)).toBe(true);
    expect(isWalkable(area, 0, 20, 1)).toBe(false);
  });

  it('keeps everything outside clear of the walls', () => {
    // The regions out past the front wall (the wing and its doorway are off to the side).
    for (const r of area.floors[0]!.regions!.filter((x) => x.maxZ > area.bounds.maxZ)) {
      if (r.minZ <= area.bounds.maxZ) {
        // The doorway: inside the opening, with room for shoulders.
        expect(r.minX).toBeGreaterThan(door.x - door.width / 2);
        expect(r.maxX).toBeLessThan(door.x + door.width / 2);
      } else expect(r.minZ).toBeGreaterThan(wallZ + 0.5);
    }
  });
});

describe('the walk to the street', () => {
  it('has a clear path down the red carpet and across the road', () => {
    const door = CASINO_FLOOR.frontDoor!;
    for (let z = CASINO_FLOOR.bounds.maxZ; z <= 33; z += 0.25)
      expect(isWalkable(CASINO_FLOOR, door.x, z), `z=${z}`).toBe(true);
  });
});
