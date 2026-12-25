import { describe, expect, it } from 'vitest';
import { floorUnder, stepChute, type ChutePose } from './aircraft';
import {
  CASINO_FLOOR,
  HANGAR,
  HOUSES,
  ROOF_LEVEL,
  STOREFRONTS,
  TOWERS,
  storefrontAt,
} from './layout';
import { heightAt, isWalkable, stepMovement } from './movement';
import {
  HOUSE_RISE,
  HOUSE_WALLS,
  ROOF_THINGS,
  SKYLINE,
  onRoof,
  overRect,
  roofAt,
  roofEdge,
  roofSpot,
  shopHeight,
} from './roofs';

const mid = (b: { minX: number; maxX: number; minZ: number; maxZ: number }) => ({
  x: (b.minX + b.maxX) / 2,
  z: (b.minZ + b.maxZ) / 2,
});
const up = (x: number, z: number) => heightAt(CASINO_FLOOR, x, z, ROOF_LEVEL);

describe('the rooftops', () => {
  it('has somewhere to stand on every one that is not a point', () => {
    for (const b of SKYLINE) {
      const { x, z } = mid(b);
      const spot = roofSpot(x, z, b.top, 0);
      if (b.steep) expect(spot).toBeNull();
      else expect(isWalkable(CASINO_FLOOR, spot!.x, spot!.z, ROOF_LEVEL)).toBe(true);
    }
  });

  it('slopes where the roof does', () => {
    for (const h of HOUSES) {
      expect(up(h.x, h.z)).toBeCloseTo(HOUSE_WALLS + HOUSE_RISE);
      const facesX = Math.abs(Math.sin(h.rotY)) > 0.5;
      const [x, z] = facesX ? [h.x + 3, h.z] : [h.x, h.z + 3];
      expect(up(x, z)).toBeGreaterThan(HOUSE_WALLS);
      expect(up(x, z)).toBeLessThan(HOUSE_WALLS + HOUSE_RISE - 1);
      // An aircraft astride the ridge sits up on it.
      expect(floorUnder(h.x + 0.5, h.z + 0.5, 20)).toBeCloseTo(HOUSE_WALLS + HOUSE_RISE);
    }
    expect(up(HANGAR.minX + 1, mid(HANGAR).z)).toBeLessThan(up(mid(HANGAR).x, mid(HANGAR).z) - 1.5);
  });

  it('keeps you on it: no walking off the edge, or through the chimney', () => {
    let seed = 3;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const b of [
      ...TOWERS,
      ...HOUSES.slice(0, 6).map((h) => ({ ...h, minX: h.x, maxX: h.x, minZ: h.z, maxZ: h.z })),
    ]) {
      const c = mid(b);
      let at = { ...roofSpot(c.x, c.z, up(c.x, c.z))!, level: ROOF_LEVEL };
      for (let i = 0; i < 60; i++) {
        const a = random() * Math.PI * 2;
        for (let k = 0; k < 15; k++)
          at = stepMovement(
            CASINO_FLOOR,
            at.x,
            at.z,
            Math.sin(a) * 0.3,
            Math.cos(a) * 0.3,
            at.level,
          );
        expect(at.level).toBe(ROOF_LEVEL);
        expect(onRoof(at.x, at.z)).toBe(true);
        for (const t of ROOF_THINGS)
          expect(Math.hypot(at.x - t.x, at.z - t.z)).toBeGreaterThanOrEqual(t.r - 1e-9);
      }
    }
  });

  it('lets you drop down from one shop to the next, but not climb back up', () => {
    const i = STOREFRONTS.findIndex((_, k) => k > 0 && shopHeight(k - 1) > shopHeight(k));
    const z = 45;
    const seam = (storefrontAt(i).x + storefrontAt(i - 1).x) / 2;
    const walk = (x: number, dx: number) => {
      let at = { x, z, level: ROOF_LEVEL };
      for (let k = 0; k < 20; k++) at = stepMovement(CASINO_FLOOR, at.x, at.z, dx, 0, at.level);
      return at.x;
    };
    expect(walk(seam - 2, 0.2)).toBeGreaterThan(seam + 1);
    expect(walk(seam + 2, -0.2)).toBeGreaterThan(seam);
  });

  it('has an edge to jump off, clear of the building, and a chute gets you down', () => {
    for (const b of SKYLINE.filter((o) => !o.steep)) {
      const c = mid(b);
      const edges = (
        [
          [b.maxX - 0.8, c.z, Math.PI / 2],
          [b.minX + 0.8, c.z, -Math.PI / 2],
          [c.x, b.maxZ - 0.8, 0],
          [c.x, b.minZ + 0.8, Math.PI],
        ] as const
      ).flatMap(([x, z, rotY]) => roofEdge(x, z, rotY) ?? []);
      expect(edges.length, JSON.stringify(b)).toBeGreaterThan(0);
      for (const edge of edges) {
        expect(overRect(b, edge.x, edge.z)).toBe(false);
        let at: ChutePose | null = edge;
        let last = edge;
        for (let k = 0; k < 3000 && at; k++) {
          last = at;
          at = stepChute(at, 0, 0, 1 / 60);
        }
        expect(last.y).toBeLessThan(b.top - 2);
      }
    }
    // Not from the middle of a big one.
    expect(roofEdge(0, 0, 0)).toBeNull();
  });

  it('is what a parachute comes down on', () => {
    const t = mid(TOWERS[3]!);
    let at: ChutePose | null = { ...t, y: 60 };
    let last = at;
    for (let k = 0; k < 3000 && at; k++) {
      last = at;
      at = stepChute(at, 0, 0, 1 / 60);
    }
    expect(last.y).toBeCloseTo(TOWERS[3]!.height, 0);
    expect(roofAt(t.x, t.z, 10)).toBeNull(); // (from below, there's nothing to stand on)
  });
});
