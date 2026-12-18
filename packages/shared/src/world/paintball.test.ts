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
    expect(paintRay(from, east, [target(6, true)], [], 0.05).hit).toBeNull();
    const low = pitchAt(6, PAINT_EYE, true);
    expect(paintRay(from, east, [target(6, true)], [], low).hit).toBe('them');
  });

  it('clears a low bunker when aimed high enough, but not a tall one', () => {
    const barrel = { x: from.x + 4, z: from.z, r: 0.6, h: 1.1 };
    const can = { ...barrel, h: 2.6 };
    // Level from standing eyes (1.55 m) clears a barrel; crouched (0.95 m) it doesn't.
    expect(paintRay(from, east, [target(8)], [barrel]).hit).toBe('them');
    expect(paintRay(from, east, [target(8)], [barrel], 0, PAINT_EYE_CROUCHED).end.x).toBeLessThan(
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
