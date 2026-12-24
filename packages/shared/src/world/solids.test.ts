/**
 * The solid things in the world: you can't walk into any of them, and none of them shuts you
 * out of anywhere you should be able to get to.
 */
import { describe, expect, it } from 'vitest';
import {
  CASINO_FLOOR,
  SEAT_REACH,
  STREET_LAMPS,
  TOWN_BENCHES,
  levelOf,
  type AreaLayout,
} from './layout';
import { SOLID_GAP, isWalkable, stairsAt, stepMovement, tryMove } from './movement';
import { sidewalks } from './pedestrians';
import { seatSpots } from './seats';

const { outdoors: _outdoors, ...indoors } = CASINO_FLOOR;
const room: AreaLayout = {
  ...indoors,
  bounds: { minX: -5, maxX: 5, minZ: -5, maxZ: 5 },
  floors: [],
  stairs: [],
  obstacles: [],
  solids: [{ minX: -1, maxX: 1, minZ: -0.5, maxZ: 0.5 }],
};

describe('solid boxes', () => {
  it('keep you a body’s width off every side, and let you slide along them', () => {
    let at = { x: 0.2, z: -3, level: 0 };
    for (let i = 0; i < 60; i++) at = stepMovement(room, at.x, at.z, 0.03, 0.1);
    expect(at.x).toBeGreaterThan(1); // slid along the front and round the end
    expect(at.z).toBeGreaterThan(0.5); // and on past it
    at = { x: 0, z: -3, level: 0 };
    for (let i = 0; i < 60; i++) at = stepMovement(room, at.x, at.z, 0, 0.1);
    expect(at.z).toBeCloseTo(-0.5 - SOLID_GAP, 1);
    expect(isWalkable(room, at.x, at.z)).toBe(true);
  });

  it('push you out by the nearest side if you are ever inside one', () => {
    const at = stepMovement(room, 0.8, 0.1, 0.001, 0);
    expect(at.x).toBeGreaterThan(1);
    expect(isWalkable(room, at.x, at.z)).toBe(true);
  });
});

describe('the whole town', { timeout: 30_000 }, () => {
  /** Everywhere you can walk to from where you come in, on both floors, on a grid. */
  const STEP = 0.4;
  const reached = new Set<string>();
  const key = (i: number, j: number, level: number) => `${i},${j},${level}`;
  const start = {
    i: Math.round(CASINO_FLOOR.spawn.x / STEP),
    j: Math.round(CASINO_FLOOR.spawn.z / STEP),
    level: 0,
  };
  const queue = [start];
  reached.add(key(start.i, start.j, 0));
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q]!;
    const from = { x: c.i * STEP, z: c.j * STEP, level: c.level };
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const to = tryMove(CASINO_FLOOR, from, from.x + di * STEP, from.z + dj * STEP);
      if (!to) continue;
      const k = key(c.i + di, c.j + dj, to.level);
      if (reached.has(k)) continue;
      reached.add(k);
      queue.push({ i: c.i + di, j: c.j + dj, level: to.level });
    }
  }
  /** Can you walk to within `reach` of a spot? */
  const canReach = (p: { x: number; z: number }, level: number, reach: number) => {
    const n = Math.ceil(reach / STEP);
    const [ci, cj] = [Math.round(p.x / STEP), Math.round(p.z / STEP)];
    for (let i = ci - n; i <= ci + n; i++)
      for (let j = cj - n; j <= cj + n; j++)
        if (
          reached.has(key(i, j, level)) &&
          Math.hypot(i * STEP - p.x, j * STEP - p.z) <= reach - 0.1
        )
          return true;
    return false;
  };

  it('lets you walk up to every seat, table and counter', () => {
    const missed = [
      ...CASINO_FLOOR.seats
        .filter((s) => !canReach(s, levelOf(s), SEAT_REACH))
        .map((s) => `seat ${s.id}`),
      ...CASINO_FLOOR.tables
        .filter((t) => !canReach(t, levelOf(t), t.interactRadius))
        .map((t) => `table ${t.id}`),
      ...CASINO_FLOOR.stations
        .filter((s) => !canReach(s, levelOf(s), s.interactRadius))
        .map((s) => `station ${s.id}`),
      ...CASINO_FLOOR.watchSpots
        .filter((w) => !canReach(w, levelOf(w), 0.8))
        .map((w) => `watching ${w.tvId} from ${w.x},${w.z}`),
    ];
    expect(missed).toEqual([]);
  });

  it('leaves no pocket you could be shut in', () => {
    const shut: string[] = [];
    for (const floor of CASINO_FLOOR.floors)
      for (const r of [CASINO_FLOOR.bounds, ...(floor.regions ?? []), ...(floor.town ?? [])])
        for (let i = Math.ceil(r.minX / STEP); i * STEP <= r.maxX; i++)
          for (let j = Math.ceil(r.minZ / STEP); j * STEP <= r.maxZ; j++) {
            const [x, z] = [i * STEP, j * STEP];
            if (reached.has(key(i, j, floor.level)) || stairsAt(CASINO_FLOOR, x, z)) continue;
            if (!isWalkable(CASINO_FLOOR, x, z, floor.level)) continue;
            // Slivers behind the benches at the edge of a sidewalk: nobody can get in there.
            if (TOWN_BENCHES.some((b) => Math.hypot(b.origin.x - x, b.origin.z - z) < 2)) continue;
            // A cell squeezed between two things: a nudge away from somewhere you can walk.
            if (!canReach({ x, z }, floor.level, 1.2)) shut.push(`${x.toFixed(1)},${z.toFixed(1)}`);
          }
    expect(shut).toEqual([]);
  });

  it('has a chair you can’t walk through at every seat of every table', () => {
    for (const t of CASINO_FLOOR.tables)
      for (const s of seatSpots(t))
        expect(isWalkable(CASINO_FLOOR, s.x, s.z, levelOf(t)), t.id).toBe(false);
  });

  it('keeps solid things out of the way of the townsfolk', () => {
    const lamps = new Set(STREET_LAMPS.map((l) => `${l.x},${l.z}`));
    const inWay = sidewalks()
      .points.filter((p) =>
        (CASINO_FLOOR.solids ?? []).some(
          (b) => !b.level && p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ,
        ),
      )
      .filter((p) => !lamps.has(`${p.x},${p.z}`));
    expect(inWay).toEqual([]);
  });
});
