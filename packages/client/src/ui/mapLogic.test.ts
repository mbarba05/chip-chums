import { CASINO_FLOOR, CHIP_DOWNS, HOUSES, SPEEDWAY, TRACKS, TRACK_IDS } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { hasBadge } from './mapIcons';
import {
  miniZoom,
  placeName,
  BIG_ZOOM,
  LANDMARKS,
  MAP_BOUNDS,
  MAP_SCALE,
  PICTURE,
  distanceText,
  onMap,
  onMinimap,
  onRim,
  placeLabels,
  toPicture,
  zoomAbout,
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

describe('big map labels', () => {
  it('never overlap: a crowded label moves round its spot, or is left out', () => {
    const label = (x: number, y: number) => ({ x, y, w: 60, h: 12 });
    const boxes = placeLabels([
      label(100, 100),
      label(100, 100),
      label(100, 100),
      label(100, 100),
      label(100, 100),
    ]);
    const placed = boxes.filter((b): b is NonNullable<typeof b> => !!b);
    expect(placed).toHaveLength(4);
    expect(boxes[4]).toBeNull();
    for (const a of placed)
      for (const b of placed)
        if (a !== b)
          expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(
            true,
          );
  });

  it('keeps clear of what is already drawn, and puts a lone label under its spot', () => {
    expect(placeLabels([{ x: 50, y: 50, w: 40, h: 10 }])[0]).toEqual({
      x: 30,
      y: 62,
      w: 40,
      h: 10,
    });
    const under = { x: 0, y: 60, w: 100, h: 20 };
    expect(placeLabels([{ x: 50, y: 50, w: 40, h: 10 }], [under])[0]!.y).toBeLessThan(50);
  });

  it('zooms about the cursor, within limits', () => {
    const v = zoomAbout({ cx: 100, cy: 100, zoom: 1 }, 2, { px: 150, py: 100 });
    expect(v).toEqual({ cx: 125, cy: 100, zoom: 2 });
    expect(zoomAbout(v, 100, { px: 0, py: 0 }).zoom).toBe(BIG_ZOOM.max);
    expect(zoomAbout(v, 0.001, { px: 0, py: 0 }).zoom).toBe(BIG_ZOOM.min);
  });
});

describe('badges and place names', () => {
  it('has drawn badges for police cars, both colors', () => {
    expect(hasBadge('🚓') && hasBadge('🚨')).toBe(true);
  });

  it('has a drawn badge for every place on the map', () => {
    for (const l of LANDMARKS) expect(hasBadge(l.icon), l.name).toBe(true);
  });

  it('says where you are', () => {
    expect(placeName({ x: 0, z: 0 })).toBe('Chip Chums Casino');
    expect(placeName({ x: 0, z: 33 })).toBe('Main Street');
    expect(placeName({ x: 76, z: 60 })).toBe('Chip Park');
    expect(placeName({ x: 9999, z: 0 })).toBeNull();
  });

  it('zooms out as you speed up, within limits', () => {
    expect(miniZoom(6)).toBe(miniZoom(0));
    expect(miniZoom(20)).toBeLessThan(miniZoom(10));
    expect(miniZoom(200)).toBeGreaterThan(1);
  });
});
