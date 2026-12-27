/** The roads round the edge of town, the beach and the freight yard. */
import { describe, expect, it } from 'vitest';
import { CAR_MODELS, CAR_OBSTACLES, DRIVE_AREAS, onRoad } from './cars';
import {
  BEACH,
  BEACH_DRIVE,
  BIG_WHEEL,
  CASINO_FLOOR,
  CONTAINER,
  CONTAINERS,
  FREIGHT_AISLES,
  FREIGHT_ROAD,
  HOUSES,
  PIER_HEAD,
  SIDE_STREETS,
  SIDE_STREET_AREAS,
  STREET,
  MAIN_EAST,
  MAIN_WEST,
  TOWERS,
  WAREHOUSES,
  PAINTBALL_LOT,
  RANGE_LOT,
  type Rect,
} from './layout';
import { isWalkable } from './movement';
import { clearView } from './police';
import { SPEEDWAY_GATE } from './speedway';
import { JUNCTIONS, STREET_LINES, routeTo, streetSpots, wayLength } from './routes';

const meet = (a: Rect, b: Rect) =>
  a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;
const named = (list: readonly Rect[], name: string) =>
  list.map((r, i) => ({ ...r, name: `${name} ${i}` }));

describe('the ring road', () => {
  it('lets you drive right round town without turning back', () => {
    const corners = [
      { x: 290, z: 30 },
      { x: 290, z: 310 },
      { x: -300, z: 310 },
      { x: -300, z: 30 },
    ];
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % 4]!;
      const way = routeTo(a, b);
      // Straight there: no further than the side of the ring itself.
      expect(wayLength(way)).toBeLessThan(Math.hypot(a.x - b.x, a.z - b.z) + 5);
    });
  });

  it('leaves only the airport and the speedway’s two gates as dead ends', () => {
    const met = (line: number, end: number) =>
      JUNCTIONS.some((j) => {
        const l = STREET_LINES[line]!;
        return j.lines.includes(line) && Math.abs((l.along === 'x' ? j.at.x : j.at.z) - end) < 12;
      });
    const dead = SIDE_STREETS.filter((_, i) => {
      const l = STREET_LINES[i + 1]!;
      return !met(i + 1, l.from) || !met(i + 1, l.to);
    }).map((s) => s.id);
    expect(dead.sort()).toEqual(['airport', 'oak', 'speedway']);
    expect(SPEEDWAY_GATE.minX).toBeLessThan(46);
  });

  it('has room for a car in the middle of every street', () => {
    const blocked = streetSpots().filter(
      (p) =>
        !DRIVE_AREAS.some((r) => p.x > r.minX && p.x < r.maxX && p.z > r.minZ && p.z < r.maxZ) ||
        CAR_OBSTACLES.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r + 1.2),
    );
    expect(blocked).toEqual([]);
  });

  it('puts no building on a street, or on another building', () => {
    const buildings = [
      ...named(TOWERS, 'tower'),
      ...named(WAREHOUSES, 'warehouse'),
      ...named([PAINTBALL_LOT, RANGE_LOT], 'lot'),
      ...HOUSES.map((h) => {
        const turned = Math.abs(Math.sin(h.rotY)) > 0.5;
        const [w, d] = turned ? [4, 4.5] : [4.5, 4];
        return { name: h.id, minX: h.x - w, maxX: h.x + w, minZ: h.z - d, maxZ: h.z + d };
      }),
    ];
    const open = [
      ...SIDE_STREET_AREAS,
      { ...STREET, minX: MAIN_WEST, maxX: MAIN_EAST },
      BEACH,
      ...FREIGHT_AISLES,
    ];
    const clash: string[] = [];
    buildings.forEach((b, i) => {
      if (open.some((r) => meet(b, r))) clash.push(`${b.name} is on a street`);
      for (const o of buildings.slice(i + 1)) if (meet(b, o)) clash.push(`${b.name}, ${o.name}`);
    });
    expect(clash).toEqual([]);
  });
});

describe('the beach', () => {
  it('can be driven onto from the end of Main Street and from Beach Drive', () => {
    const { length } = CAR_MODELS.sedan;
    for (let x = -290; x >= -325; x -= 1)
      expect(onRoad({ x, z: 29.5, rotY: -Math.PI / 2 }, length), `${x}`).toBe(true);
    for (let x = BEACH_DRIVE.at; x >= -325; x -= 1)
      expect(onRoad({ x, z: 200, rotY: -Math.PI / 2 }, length), `${x}`).toBe(true);
  });

  it('has a pier you can walk out along, round the big wheel', () => {
    for (let x = -320; x > -397; x -= 1)
      expect(isWalkable(CASINO_FLOOR, x, 141), `${x}`).toBe(true);
    expect(isWalkable(CASINO_FLOOR, PIER_HEAD.minX + 2, 130)).toBe(true);
    expect(isWalkable(CASINO_FLOOR, BIG_WHEEL.x, BIG_WHEEL.z)).toBe(false);
    expect(isWalkable(CASINO_FLOOR, -460, 170)).toBe(false); // past the buoys
  });
});

describe('the freight yard', () => {
  it('can be driven through from Main Street to Freight Road', () => {
    const { length } = CAR_MODELS.sedan;
    for (let z = 34; z <= 61; z += 0.5)
      expect(onRoad({ x: 153.5, z, rotY: 0 }, length), `${z}`).toBe(true);
    for (let x = 154; x <= FREIGHT_ROAD.at; x += 0.5)
      expect(onRoad({ x, z: 61.5, rotY: Math.PI / 2 }, length), `${x}`).toBe(true);
  });

  it('hides you behind its stacks, which are all clear of the aisles', () => {
    expect(clearView({ x: 121, z: 49 }, { x: 170, z: 73 })).toBe(false);
    expect(clearView({ x: 121, z: 49 }, { x: 240, z: 49 })).toBe(true);
    for (const { x, z } of CONTAINERS) {
      const [w, d] = [CONTAINER.long / 2, CONTAINER.wide / 2];
      const box = { minX: x - w, maxX: x + w, minZ: z - d, maxZ: z + d };
      expect(FREIGHT_AISLES.some((r) => meet(r, box))).toBe(false);
    }
  });
});
