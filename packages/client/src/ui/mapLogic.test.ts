import { CASINO_FLOOR, CHIP_DOWNS, HOUSES, SPEEDWAY, TRACKS, TRACK_IDS } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import {
  LANDMARKS,
  MAP_BOUNDS,
  MAP_SCALE,
  PICTURE,
  distanceText,
  onMap,
  onMinimap,
  onRim,
  toPicture,
} from './mapLogic';

/** The way the camera looks at this yaw (see the player controller and the orbit camera). */
const ahead = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });

describe('the town map', () => {
  it('covers the whole town: the casino, every house, both tracks', () => {
    const r = CASINO_FLOOR.bounds;
    const corners = [
      { x: r.minX, z: r.minZ },
      { x: r.maxX, z: r.maxZ },
      { x: SPEEDWAY.minX, z: SPEEDWAY.minZ },
      { x: SPEEDWAY.maxX, z: SPEEDWAY.maxZ },
      { x: CHIP_DOWNS.minX, z: CHIP_DOWNS.minZ },
      { x: CHIP_DOWNS.maxX, z: CHIP_DOWNS.maxZ },
      ...HOUSES,
      ...TRACK_IDS.flatMap((t) => TRACKS[t].line),
    ];
    for (const p of corners) expect(onMap(p), `${p.x}, ${p.z}`).toBe(true);
    for (const l of LANDMARKS) expect(onMap(l), l.name).toBe(true);
  });

  it('draws the town as seen from above, +z up: the picture runs from the map’s corner', () => {
    expect(toPicture({ x: MAP_BOUNDS.maxX, z: MAP_BOUNDS.maxZ })).toEqual({ px: 0, py: 0 });
    const se = toPicture({ x: MAP_BOUNDS.minX, z: MAP_BOUNDS.minZ });
    expect(se.px).toBeCloseTo(PICTURE.w, 0);
    expect(se.py).toBeCloseTo(PICTURE.h, 0);
    // +z is up the picture; from above, that puts +x on the left (not a mirror image).
    expect(toPicture({ x: 0, z: 10 }).py).toBeLessThan(toPicture({ x: 0, z: 0 }).py);
    expect(toPicture({ x: 0, z: 0 }).px - toPicture({ x: 10, z: 0 }).px).toBe(10 * MAP_SCALE);
  });

  it('turns the minimap so what the camera looks at is straight up, and its right is right', () => {
    const you = { x: 12, z: -7 };
    for (const yaw of [0, 0.7, Math.PI / 2, 2.5, -1.2]) {
      const f = ahead(yaw);
      const front = onMinimap({ x: you.x + f.x * 10, z: you.z + f.z * 10 }, you, yaw, 2);
      expect(front.sx).toBeCloseTo(0);
      expect(front.sy).toBeCloseTo(-20);
      // The camera's right, looking along f with y up: (−f.z, f.x).
      const right = onMinimap({ x: you.x - f.z * 10, z: you.z + f.x * 10 }, you, yaw, 2);
      expect(right.sx).toBeCloseTo(20);
      expect(right.sy).toBeCloseTo(0);
    }
    expect(onMinimap(you, you, 1, 2)).toEqual({ sx: 0, sy: 0 });
  });

  it('pulls far pins onto the rim, pointing the same way', () => {
    expect(onRim({ sx: 30, sy: 40 }, 100)).toEqual({ sx: 30, sy: 40, clipped: false });
    const rim = onRim({ sx: 300, sy: 400 }, 100);
    expect(rim.clipped).toBe(true);
    expect(rim.sx).toBeCloseTo(60);
    expect(rim.sy).toBeCloseTo(80);
  });

  it('says how far in meters, or kilometers when it’s a long way', () => {
    expect(distanceText(42.4)).toBe('42 m');
    expect(distanceText(1234)).toBe('1.2 km');
  });
});
