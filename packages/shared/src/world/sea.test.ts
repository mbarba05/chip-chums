import { describe, expect, it } from 'vitest';
import { BEACH, CASINO_FLOOR, PIER, PIER_HEAD } from './layout';
import { heightAt, isWalkable, stepMovement, tryMove } from './movement';
import { clearView } from './police';
import {
  FLOAT,
  PIER_LADDERS,
  SEA,
  SEA_Y,
  SWIM_FAST,
  SWIM_SPEED,
  SWIM_TIRED,
  SWIM_X,
  WADE,
  inSea,
  ladderFrom,
  onPier,
  paceInSea,
  swimming,
} from './sea';

const go = (x: number, z: number, dx: number, dz: number) =>
  stepMovement(CASINO_FLOOR, x, z, dx, dz);
const high = (x: number, z: number) => heightAt(CASINO_FLOOR, x, z, 0);

describe('the sea', () => {
  it('is somewhere you can walk into off the sand, swim out to the buoys, and come back', () => {
    const out = go(BEACH.minX + 5, 80, -200, 0);
    expect(out.x).toBeCloseTo(SEA.minX, 0);
    expect(swimming(out.x, out.z)).toBe(true);
    expect(go(out.x, out.z, 110, 0).x).toBeGreaterThan(BEACH.minX);
    // Nor off either end of the beach.
    expect(go(-400, 80, 0, -200).z).toBeGreaterThanOrEqual(SEA.minZ - 1e-6);
    expect(go(-400, 220, 0, 200).z).toBeLessThanOrEqual(SEA.maxZ + 1e-6);
  });

  it('gets deeper bit by bit, with no steps, till you float', () => {
    expect(high(BEACH.minX + 6, 80)).toBe(0);
    for (let x: number = BEACH.minX + 6; x > SEA.minX; x -= 0.25) {
      const step = high(x, 80) - high(x - 0.25, 80);
      expect(step).toBeGreaterThanOrEqual(-1e-9);
      expect(step).toBeLessThan(0.15);
    }
    expect(high(SEA.minX + 1, 80)).toBeCloseTo(SEA_Y - FLOAT);
  });

  it('goes round the pier, not under it, and you don’t fall off it', () => {
    const { minZ, maxZ } = PIER;
    expect(go(-370, minZ - 10, 0, 40).z).toBeLessThan(minZ);
    expect(go(-370, maxZ + 10, 0, -40).z).toBeGreaterThan(maxZ);
    expect(go(-370, (minZ + maxZ) / 2, 0, -40).z).toBeGreaterThanOrEqual(minZ);
    expect(go(-430, 100, 0, 80).z).toBeCloseTo(180);
    expect(high(-370, minZ + 1)).toBe(0);
    // Not in one long step either.
    const from = { x: -370, z: minZ - 1, level: 0 };
    expect(tryMove(CASINO_FLOOR, from, -370, minZ + 1)).toBeNull();
  });

  it('slows you down, less with breath to spare', () => {
    expect(paceInSea(BEACH.minX + 6, 80, 6, false, false)).toBe(6);
    expect(paceInSea(SWIM_X + 2, 80, 6, false, false)).toBeCloseTo(6 * WADE);
    const at = (fast: boolean, tired: boolean) => paceInSea(-380, 80, 6, fast, tired);
    expect([at(false, false), at(true, false), at(false, true)]).toEqual([
      SWIM_SPEED,
      SWIM_FAST,
      SWIM_TIRED,
    ]);
  });

  it('is in plain sight from the beach', () => {
    expect(clearView({ x: BEACH.minX + 3, z: 80 }, { x: -375, z: 90 })).toBe(true);
    expect(clearView({ x: BEACH.minX + 3, z: 141 }, { x: PIER_HEAD.minX + 5, z: 141 })).toBe(true);
  });
});

describe('the pier’s ladders', () => {
  it('each have room at the top and the bottom, and take you there and back', () => {
    for (const { top, foot } of PIER_LADDERS) {
      expect(isWalkable(CASINO_FLOOR, top.x, top.z)).toBe(true);
      expect(onPier(top.x, top.z)).toBe(true);
      expect(isWalkable(CASINO_FLOOR, foot.x, foot.z)).toBe(true);
      expect(swimming(foot.x, foot.z)).toBe(true);
      expect(ladderFrom(top.x, top.z)).toMatchObject({ to: foot, dive: true });
      expect(ladderFrom(foot.x, foot.z)).toMatchObject({ to: top, dive: false });
    }
    expect(ladderFrom(-385, 141)).toBeNull();
    expect(inSea(-385, 141)).toBe(false);
  });
});
