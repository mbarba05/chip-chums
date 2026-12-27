import { describe, expect, it } from 'vitest';
import { CAR_OBSTACLES, onRoad } from './cars';
import {
  CASINO_FLOOR,
  CURB_THINGS,
  HOUSES,
  SIGNAL_CROSSINGS,
  SIGNAL_POSTS,
  STREET_LAMPS,
  SIDE_STREET_AREAS,
  ROAD,
} from './layout';
import { isWalkable } from './movement';
import { sidewalks } from './pedestrians';
import { signalColor, signalsAt } from './signals';

describe('street lamps', () => {
  it('stand beside the streets, never out in one where another joins it', () => {
    const inRoad = STREET_LAMPS.filter((l) =>
      [{ ...ROAD, minX: -300, maxX: 290 }, ...SIDE_STREET_AREAS].some(
        (r) => l.x > r.minX && l.x < r.maxX && l.z > r.minZ && l.z < r.maxZ,
      ),
    );
    expect(inRoad).toEqual([]);
  });
});

describe('traffic lights', () => {
  it('never let both ways go at once, and give each a turn', () => {
    for (const s of SIGNAL_CROSSINGS) {
      const seen = new Set<string>();
      for (let t = 0; t < 60_000; t += 100) {
        const [x, z] = [signalColor(s, 'x', t), signalColor(s, 'z', t)];
        expect(x === 'red' || z === 'red').toBe(true);
        seen.add(`x ${x}`).add(`z ${z}`);
      }
      expect(seen.size).toBe(6);
    }
  });

  it('hang at junctions, off the road', () => {
    for (const s of SIGNAL_CROSSINGS) expect(signalsAt(s.x, s.z)).toBe(s);
    expect(signalsAt(8, 110)).toBeNull();
    for (const p of SIGNAL_POSTS) expect(isWalkable(CASINO_FLOOR, p.x, p.z)).toBe(false);
  });
});

describe('things along the curbs', () => {
  it('are solid to people and to cars', () => {
    for (const c of CURB_THINGS) {
      expect(isWalkable(CASINO_FLOOR, c.x, c.z)).toBe(false);
      expect(CAR_OBSTACLES.some((o) => o.x === c.x && o.z === c.z)).toBe(true);
    }
  });

  it('keep clear of paths, gates, driveways, lamps and each other', () => {
    const near = (p: { x: number; z: number }, q: { x: number; z: number }) =>
      Math.hypot(p.x - q.x, p.z - q.z);
    const others = [...STREET_LAMPS, ...SIGNAL_POSTS];
    const bad = CURB_THINGS.filter(
      (c, i) =>
        sidewalks().points.some((p) => near(c, p) < c.room) ||
        HOUSES.some((h) => near(c, h.gate) < 1.5) ||
        others.some((o) => near(c, o) < 1.5) ||
        CURB_THINGS.some((o, j) => j < i && near(c, o) < 1.3),
    );
    expect(bad).toEqual([]);
  });

  it('are all over town, some of every kind', () => {
    const kinds = new Map<string, number>();
    for (const c of CURB_THINGS) kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1);
    expect(kinds.size).toBe(7);
    expect(CURB_THINGS.length).toBeGreaterThan(90);
    expect(CURB_THINGS.length).toBeLessThan(220);
    expect(onRoad({ x: 0, z: 29.5, rotY: Math.PI / 2 }, 4)).toBe(true);
  });
});
