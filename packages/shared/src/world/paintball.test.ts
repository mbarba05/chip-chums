import { describe, expect, it } from 'vitest';
import { LEVEL_XP, fitnessLevel, shownLevel } from './body';
import { PAINT_COVER, PAINT_FIELD } from './layout';
import { PAINT_BODY, PAINT_EYE, PAINT_EYE_CROUCHED, paintRay, pitchAt } from './paintball';

/** Somewhere open in the middle of the field, with nothing in the way going +x for 8 m. */
const from = { x: (PAINT_FIELD.minX + PAINT_FIELD.maxX) / 2, z: PAINT_FIELD.minZ + 3 };
const east = Math.PI / 2;
const target = (dx: number, crouched = false) => ({
  id: 'them',
  x: from.x + dx,
  z: from.z,
  crouched,
});

describe('a paintball in three dimensions', () => {
  it('hits someone straight ahead when you aim level, or at their middle', () => {
    expect(paintRay(from, east, [target(6)], []).hit).toBe('them');
    expect(paintRay(from, east, [target(6)], [], pitchAt(6, PAINT_EYE, false)).hit).toBe('them');
  });

  it('flies over their head aimed up, and into the ground aimed down', () => {
    const up = paintRay(from, east, [target(6)], [], 0.5);
    expect(up.hit).toBeNull();
    expect(up.endY).toBeGreaterThan(PAINT_BODY);
    const down = paintRay(from, east, [target(10)], [], -0.6);
    expect(down.hit).toBeNull();
    expect(down.endY).toBeCloseTo(0, 6);
    expect(Math.abs(down.end.x - from.x)).toBeCloseTo(PAINT_EYE / Math.tan(0.6), 5);
  });

  it('goes over someone crouched when aimed at standing height, not at their middle', () => {
    expect(paintRay(from, east, [target(6, true)], [], 0.12).hit).toBeNull();
    const low = pitchAt(6, PAINT_EYE, true);
    expect(paintRay(from, east, [target(6, true)], [], low).hit).toBe('them');
  });

  it('reaches anyone you can see, right across the field', () => {
    const F = PAINT_FIELD;
    const corner = { x: F.minX + 1, z: F.minZ + 1 };
    const far = { id: 'far', x: F.maxX - 1, z: F.maxZ - 1 };
    const yaw = Math.atan2(far.x - corner.x, far.z - corner.z);
    expect(paintRay(corner, yaw, [far], []).hit).toBe('far');
  });

  it('counts a ball to the head, or coming down on top of it', () => {
    const atHeight = (y: number, d = 6) => Math.atan2(y - PAINT_EYE, d);
    expect(paintRay(from, east, [target(6)], [], atHeight(2.2)).hit).toBe('them');
    expect(paintRay(from, east, [target(6, true)], [], atHeight(1.85)).hit).toBe('them');
    // From up high, over the near edge of them and down onto the top.
    const steep = paintRay(from, east, [target(3)], [], atHeight(2.3, 3), 4);
    expect(steep.hit).toBeNull();
    expect(paintRay(from, east, [target(3)], [], -Math.atan2(4 - 2.3, 3), 4).hit).toBe('them');
  });

  it('lets a ball past the slope of a wedge, but not through it', () => {
    const wedge = { x: from.x + 4, z: from.z, r: 1, h: 2, tip: 2 };
    const beside = { ...wedge, z: from.z + 0.7 };
    expect(paintRay(from, east, [target(8)], [wedge], 0, 1.2).hit).toBeNull();
    expect(paintRay(from, east, [target(8)], [beside], 0, 1.2).hit).toBe('them');
  });

  it('clears a low bunker when aimed high enough, but not a tall one', () => {
    const barrel = { x: from.x + 4, z: from.z, r: 0.6, h: 1.1 };
    const can = { ...barrel, h: 2.6 };
    // Level from standing eyes clears something a crouched critter can't see over.
    const chest = { ...barrel, h: (PAINT_EYE + PAINT_EYE_CROUCHED) / 2 };
    expect(paintRay(from, east, [target(8)], [barrel]).hit).toBe('them');
    expect(paintRay(from, east, [target(8)], [chest]).hit).toBe('them');
    expect(paintRay(from, east, [target(8)], [chest], 0, PAINT_EYE_CROUCHED).end.x).toBeLessThan(
      from.x + 4,
    );
    expect(paintRay(from, east, [target(8)], [can]).hit).toBeNull();
    // Every bunker on the field has a height.
    expect(PAINT_COVER.every((c) => c.h > 1)).toBe(true);
  });
});

describe('fitness levels', () => {
  it('start at level 1 and top out at level 10', () => {
    expect(shownLevel(fitnessLevel(0))).toBe(1);
    expect(shownLevel(fitnessLevel(LEVEL_XP[1]))).toBe(2);
    expect(shownLevel(fitnessLevel(100_000))).toBe(10);
  });
});
