import { describe, expect, it } from 'vitest';
import { CAR_MODELS, CAR_OBSTACLES, onRoad, stepCar } from './cars';
import {
  SPEEDWAY,
  TRACKS,
  TRACK_IDS,
  locateOnTrack,
  rivalFinish,
  rivalPose,
  surfaceAt,
  trackPoint,
} from './speedway';

describe('Chip Speedway', () => {
  it('fits both tracks inside the fence, clear of each other', () => {
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      for (let s = 0; s < t.length; s += 1)
        for (const side of [-1, 1]) {
          const p = trackPoint(t, s, (side * t.width) / 2);
          expect(p.x, `${id} at ${s}`).toBeGreaterThan(SPEEDWAY.minX + 1);
          expect(p.x).toBeLessThan(SPEEDWAY.maxX - 1);
          expect(p.z).toBeGreaterThan(SPEEDWAY.minZ + 1);
          expect(p.z).toBeLessThan(SPEEDWAY.maxZ - 1);
        }
    }
    const { oval, dirt } = TRACKS;
    let closest = Infinity;
    for (const a of oval.line)
      for (const b of dirt.line) closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
    expect(closest).toBeGreaterThan(oval.width / 2 + dirt.width / 2 + 4);
  });

  it('bends no tighter than a track can draw (its inside edge would fold over itself)', () => {
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      const n = t.line.length;
      // The radius of the circle through points 3 m either side of each one.
      for (let i = 0; i < n; i++) {
        const a = t.line[(i - 6 + n) % n]!;
        const b = t.line[i]!;
        const c = t.line[(i + 6) % n]!;
        const area2 = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
        if (area2 < 1e-6) continue; // dead straight
        const radius =
          (Math.hypot(b.x - a.x, b.z - a.z) *
            Math.hypot(c.x - b.x, c.z - b.z) *
            Math.hypot(a.x - c.x, a.z - c.z)) /
          (2 * area2);
        expect(radius, `${id} at (${b.x.toFixed(1)}, ${b.z.toFixed(1)})`).toBeGreaterThan(
          t.width / 2 + 3,
        );
      }
    }
  });

  it('never runs a track back across itself', () => {
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      const pts = t.line.filter((_, i) => i % 4 === 0);
      const gap = (i: number, j: number) => {
        const d = Math.abs(i - j) * 2; // meters apart, along the track
        return Math.min(d, t.length - d);
      };
      for (let i = 0; i < pts.length; i++)
        for (let j = i + 1; j < pts.length; j++)
          if (gap(i, j) > t.width * 3)
            expect(
              Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.z - pts[j]!.z),
              `${id}: ${i * 2}m and ${j * 2}m round`,
            ).toBeGreaterThan(t.width + 1);
    }
  });

  it('lines the grid up on the track behind the start, with room for every car', () => {
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      for (const [i, slot] of t.grid.entries()) {
        expect(surfaceAt(slot.x, slot.z)).toBe(t.surface);
        expect(onRoad(slot, CAR_MODELS.pickup.length)).toBe(true);
        for (const other of t.grid.slice(i + 1))
          expect(Math.hypot(slot.x - other.x, slot.z - other.z)).toBeGreaterThan(3.5);
      }
    }
  });

  it('knows grass from track', () => {
    const { oval, dirt } = TRACKS;
    expect(surfaceAt(oval.line[0]!.x, oval.line[0]!.z)).toBe('asphalt');
    expect(surfaceAt(dirt.line[0]!.x, dirt.line[0]!.z)).toBe('dirt');
    expect(surfaceAt(74, 126)).toBe('grass'); // the oval's infield
    expect(surfaceAt(0, 26)).toBe('road'); // Main Street
  });

  it('holds a car back on the grass', () => {
    const model = CAR_MODELS.roadster;
    let pose = { x: 74, z: 116, rotY: 0, speed: 0 };
    for (let i = 0; i < 60; i++)
      pose = stepCar(pose, { throttle: 1, steer: 0, boost: false }, model, 1 / 30);
    expect(pose.speed).toBeLessThan(model.maxSpeed * 0.5);
  });

  it('keeps the hay bales off the racing line', () => {
    const { dirt } = TRACKS;
    expect(dirt.bales.length).toBeGreaterThan(3);
    for (const b of dirt.bales) {
      expect(locateOnTrack(dirt, b.x, b.z).off).toBeGreaterThan(dirt.width / 2);
      expect(CAR_OBSTACLES).toContainEqual(b);
    }
  });

  it('drives the rivals round on the track, finishing when the sums say they do', () => {
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      t.rivals.forEach((rival, i) => {
        const slot = i + 1;
        const end = rivalFinish(t, rival, slot);
        expect(end).toBeGreaterThan(10);
        for (let s = 0; s < end; s += 0.25) {
          const p = rivalPose(t, rival, slot, s);
          expect(locateOnTrack(t, p.x, p.z).off, `${rival.name} at ${s}s`).toBeLessThan(
            t.width / 2,
          );
        }
        // At the start it sits on its grid slot.
        const start = rivalPose(t, rival, slot, 0);
        expect(start.x).toBeCloseTo(t.grid[slot]!.x, 5);
        expect(start.z).toBeCloseTo(t.grid[slot]!.z, 5);
      });
    }
  });
});
