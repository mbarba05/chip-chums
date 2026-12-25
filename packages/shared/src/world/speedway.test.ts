import { describe, expect, it } from 'vitest';
import { CAR_MODELS, CAR_OBSTACLES, onRoad, stepCar } from './cars';
import { tunedModel } from './carMods';
import { CASINO_FLOOR } from './layout';
import { heightAt, isWalkable } from './movement';
import {
  BANK_BOULDERS,
  GRANDSTANDS,
  GRID_SLOTS,
  STAND_SEATS,
  standHeight,
  standLocal,
  standRect,
  standRow,
  standStep,
  standWorld,
  SPEEDWAY,
  TRACKS,
  TRACK_IDS,
  locateOnTrack,
  racePace,
  surfaceAt,
  SPEEDWAY_ROADS,
  SPEEDWAY_ROUTES,
  roadLine,
  terrainHeight,
  trackHeight,
  trackPoint,
  BRIDGE,
  bridgeStops,
  groundUnder,
  overBridge,
} from './speedway';

describe('Chip Speedway', () => {
  it('fits every track inside the fence, the oval and Mud Run clear of each other', () => {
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
    // (The Pretzel is meant to, on its bridge.)
    for (const id of TRACK_IDS.filter((t) => t !== 'pretzel')) {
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

  it("paves a road from the gate to every track, so cars needn't cross the grass", () => {
    for (const { a, b, width } of SPEEDWAY_ROADS) {
      // All along it, and right across it, it's road (or a track, where it meets one).
      for (let t = 0; t <= 1; t += 0.05)
        for (const across of [-width / 2 + 0.2, 0, width / 2 - 0.2]) {
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len = Math.hypot(dx, dz);
          const x = a.x + dx * t - (dz / len) * across;
          const z = a.z + dz * t + (dx / len) * across;
          expect(surfaceAt(x, z), `${x}, ${z}`).not.toBe('grass');
        }
    }
    // Each road's ends are on tracks (or at the gate): it joins them up.
    const ends = SPEEDWAY_ROADS.flatMap(({ a, b }) => [a, b]);
    const tracks = new Set(ends.map((p) => surfaceAt(p.x, p.z)));
    expect(tracks).toContain('asphalt');
    expect(tracks).toContain('dirt');
    // And every track is reached.
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      expect(
        ends.some((p) => locateOnTrack(t, p.x, p.z).off <= t.width / 2),
        id,
      ).toBe(true);
    }
  });

  it('keeps the roads off the courses: only an entry meets a track, and only its own', () => {
    for (const { a, b, width, entry } of SPEEDWAY_ROADS) {
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      for (let d = 0; d <= len; d += 0.5)
        for (const across of [-width / 2, 0, width / 2]) {
          const x = a.x + ((b.x - a.x) * d) / len - ((b.z - a.z) / len) * across;
          const z = a.z + ((b.z - a.z) * d) / len + ((b.x - a.x) / len) * across;
          for (const id of TRACK_IDS) {
            if (id === entry) continue;
            const t = TRACKS[id];
            expect(locateOnTrack(t, x, z).off, `${id} at ${x}, ${z}`).toBeGreaterThan(
              t.width / 2 + 1,
            );
          }
        }
    }
    // Every track has its one way on.
    for (const id of TRACK_IDS)
      expect(SPEEDWAY_ROUTES.filter((r) => r.entry === id)).toHaveLength(1);
  });

  it("rounds the roads' corners: no sharp turn anywhere along them", () => {
    for (const route of SPEEDWAY_ROUTES) {
      const line = roadLine(route);
      for (let i = 1; i < line.length - 1; i++) {
        const [a, b, c] = [line[i - 1]!, line[i]!, line[i + 1]!];
        const h1 = Math.atan2(b.z - a.z, b.x - a.x);
        const h2 = Math.atan2(c.z - b.z, c.x - b.x);
        const bend = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)));
        expect(bend).toBeLessThan(0.4);
      }
    }
  });

  it('paces the rivals to the fastest car on the grid, so every race is close', () => {
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      const lead = Math.max(...t.rivals.map((r) => r.speed));
      const slow = Math.min(...t.rivals.map((r) => r.speed));
      // A tight field: the back marker isn't far off the leader.
      expect(slow / lead).toBeGreaterThan(0.8);
      // A faster car brings out faster rivals.
      const bubble = racePace(t, CAR_MODELS.bubble);
      const roadster = racePace(t, CAR_MODELS.roadster);
      expect(roadster).toBeGreaterThan(bubble);
      // Tuning a car up brings out faster ones too.
      const tuned = racePace(t, tunedModel({ model: 'roadster', tune: 3 }));
      expect(tuned).toBeGreaterThan(roadster);
    }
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

  it('runs Ridge Run long, over hills, from a flat start', () => {
    const { ridge, oval, dirt } = TRACKS;
    expect(ridge.length).toBeGreaterThan(2.5 * dirt.length);
    expect(Math.max(...ridge.heights)).toBeGreaterThan(6);
    // Flat where the grid lines up and the gantry stands.
    for (const slot of ridge.grid) expect(terrainHeight(slot.x, slot.z)).toBe(0);
    expect(trackHeight(ridge, 0)).toBe(0);
    // Never steeper than a cartoon car can manage.
    for (let s = 0; s < ridge.length; s += 1)
      expect(Math.abs(trackHeight(ridge, s + 1) - trackHeight(ridge, s))).toBeLessThan(0.18);
    // The other tracks, and the town, stay flat.
    for (const t of [oval, dirt])
      for (const p of t.line.filter((_, i) => i % 10 === 0))
        expect(terrainHeight(p.x, p.z)).toBe(0);
    expect(terrainHeight(0, 26)).toBe(0);
  });

  it('lays the ground over the hills with the road on it and no steps in between', () => {
    const { ridge } = TRACKS;
    // Across the road and its curbs, the ground is the road's height there.
    for (let s = 0; s < ridge.length; s += 2)
      for (const off of [-ridge.width / 2 - 0.8, 0, ridge.width / 2 + 0.8]) {
        const p = trackPoint(ridge, s, off);
        expect(Math.abs(terrainHeight(p.x, p.z) - trackHeight(ridge, s)), `at ${s}m`).toBeLessThan(
          0.12,
        );
      }
    // A walk across the hills, a meter at a time, never meets a cliff.
    for (let x = 140; x < 258; x += 4)
      for (let z = 88; z < 226; z += 1)
        expect(
          Math.abs(terrainHeight(x, z + 1) - terrainHeight(x, z)),
          `at ${x},${z}`,
        ).toBeLessThan(1.2);
  });

  it('gives every track a grid of eight and rivals in lanes of their own', () => {
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      expect(t.grid).toHaveLength(GRID_SLOTS);
      expect(t.rivals.length).toBeGreaterThanOrEqual(4);
      const lanes = t.rivals.map((r) => r.lane).sort((a, b) => a - b);
      for (let i = 1; i < lanes.length; i++)
        expect(lanes[i]! - lanes[i - 1]!).toBeGreaterThanOrEqual(2);
    }
  });

  it('has grandstands you can walk up from the gate, row by row, and sit on', () => {
    for (const stand of GRANDSTANDS) {
      const { run, rise } = standStep(stand);
      // A step up every row, from the ground in front to the back.
      const mid = (stand.from + stand.to) / 2;
      const at = (back: number) => standWorld(stand, mid, back);
      expect(standHeight(at(-0.5).x, at(-0.5).z)).toBe(0);
      for (let row = 0; row < stand.rows; row++) {
        const p = at(row * run + 0.5);
        expect(standRow(stand, p.x, p.z)).toBe(row);
        expect(standHeight(p.x, p.z)).toBeCloseTo((row + 1) * rise);
      }
      if (stand.track === 'downs') continue; // Chip Downs' (see downs.test.ts).
      if (stand.style === 'bleachers') {
        // Outside the fence, clear of the track.
        expect(stand.front).toBeLessThan(SPEEDWAY.minX - 1);
      } else {
        // Inside, a good way back from every track's road, with boulders in front.
        const r = standRect(stand);
        for (const t of TRACK_IDS)
          for (const p of TRACKS[t].line)
            expect(
              Math.max(r.minX - p.x, 0, p.x - r.maxX) ** 2 +
                Math.max(r.minZ - p.z, 0, p.z - r.maxZ) ** 2,
            ).toBeGreaterThan((TRACKS[t].width / 2 + 5) ** 2);
        expect(
          BANK_BOULDERS.some(
            (b) =>
              standRow(stand, b.x, b.z) < 0 && Math.hypot(b.x - at(-0.7).x, b.z - at(-0.7).z) < 1.5,
          ),
        ).toBe(true);
      }
    }
    // Every track has somewhere to watch it from.
    for (const t of TRACK_IDS) expect(GRANDSTANDS.some((s) => s.track === t)).toBe(true);
    // Seats along every row, on the row's top, facing the track, and room to reach them.
    expect(STAND_SEATS.length).toBeGreaterThan(250);
    const ids = new Set(STAND_SEATS.map((s) => s.id));
    expect(ids.size).toBe(STAND_SEATS.length);
    for (const seat of STAND_SEATS) {
      expect(seat.height).toBeCloseTo(heightAt(CASINO_FLOOR, seat.x, seat.z, 0));
      const stand = GRANDSTANDS.find((s) => standRow(s, seat.x, seat.z) >= 0)!;
      expect(seat.kind).toBe(stand.style === 'bank' ? 'log' : 'bleacher');
      // Facing out over the front.
      const ahead = standLocal(stand, seat.x + Math.sin(seat.rotY), seat.z + Math.cos(seat.rotY));
      expect(ahead.back).toBeLessThan(standLocal(stand, seat.x, seat.z).back);
      expect(isWalkable(CASINO_FLOOR, seat.x, seat.z, 0)).toBe(true);
    }
    // And a way to the oval's stands from the gate, without crossing the track.
    for (const z of [101, 104, 116, 119]) expect(isWalkable(CASINO_FLOOR, 50, z, 0)).toBe(true);
  });
});

describe('the Pretzel', () => {
  const { pretzel } = TRACKS;
  const { x, z, way, height, reach } = BRIDGE;
  /** Which way each road runs at the crossing. */
  const over = Math.atan2(way.x, way.z);
  const under = Math.atan2(-way.x, way.z);

  it('crosses itself once, on a bridge high enough to drive under', () => {
    const at = pretzel.line.flatMap((p, i) =>
      Math.hypot(p.x - x, p.z - z) < 0.4 ? [Math.round(pretzel.heights[i]!)] : [],
    );
    expect(new Set(at)).toEqual(new Set([0, height]));
    expect(height - 0.6).toBeGreaterThan(
      Math.max(...Object.values(CAR_MODELS).map((m) => m.height)) + 1,
    );
  });

  it('keeps the road under the bridge flat and clear, right across', () => {
    for (let d = -20; d <= 20; d += 0.5)
      for (const off of [-5.8, -3, 0, 3, 5.8]) {
        const px = x + Math.sin(under) * d + Math.cos(under) * off;
        const pz = z + Math.cos(under) * d - Math.sin(under) * off;
        expect(terrainHeight(px, pz), `${d}, ${off}`).toBeLessThan(0.15);
      }
  });

  it('carries the road over it: the ground meets the deck at both ends', () => {
    let y = 0;
    for (let s = 30; s < 125; s += 0.5) {
      for (const off of [-4, 4]) {
        const p = trackPoint(pretzel, s, off);
        const ground = groundUnder(p.x, p.z, trackHeight(pretzel, s));
        expect(Math.abs(ground - trackHeight(pretzel, s)), `at ${s}`).toBeLessThan(0.25);
      }
      // And driving it, you never drop through.
      const p = trackPoint(pretzel, s, 0);
      const next = groundUnder(p.x, p.z, y);
      expect(Math.abs(next - y)).toBeLessThan(0.35);
      y = next;
    }
    // Going under it, you stay under it.
    expect(overBridge(x, z)).toBe(true);
    expect(groundUnder(x, z, 0)).toBe(0);
  });

  it('has parapets up top, and walls down below, but lets you by where there’s road', () => {
    const pose = (along: number, across: number, rotY: number) => ({
      x: x + way.x * along + way.z * across,
      z: z + way.z * along - way.x * across,
      rotY,
    });
    const L = 4.4;
    const mid = pose(0, 0, over);
    expect(bridgeStops(mid, pose(0, 3, over), height, L)).toBe(false);
    expect(bridgeStops(pose(0, 4, over), pose(0, 4.6, over), height, L)).toBe(true);
    expect(bridgeStops(pose(0, 4.6, over), pose(0, 4.4, over), height, L)).toBe(false); // back in
    // Below: through on the road, not into the end of a ramp.
    for (const d of [-14, -7, 0, 7, 14]) {
      const p = { x: x + Math.sin(under) * d, z: z + Math.cos(under) * d, rotY: under };
      expect(bridgeStops(p, p, 0, L)).toBe(false);
    }
    expect(bridgeStops(mid, pose(reach - 1, 0, over), 0, L)).toBe(true);
  });

  it('knows which road you’re on at the crossing by the way you’re going', () => {
    for (const back of [0, Math.PI]) {
      const top = locateOnTrack(pretzel, x, z, over + back).along;
      const low = locateOnTrack(pretzel, x, z, under + back).along;
      expect(trackHeight(pretzel, top)).toBe(height);
      expect(trackHeight(pretzel, low)).toBe(0);
    }
  });

  it('starts flat, clear of the bridge, with its bumps between the bends', () => {
    for (const slot of pretzel.grid) expect(terrainHeight(slot.x, slot.z)).toBe(0);
    expect(trackHeight(pretzel, 0)).toBe(0);
    const { x: sx, z: sz } = pretzel.line[0]!;
    expect(overBridge(sx, sz)).toBe(false);
    for (let s = 0; s < pretzel.length; s += 1)
      expect(Math.abs(trackHeight(pretzel, s + 1) - trackHeight(pretzel, s))).toBeLessThan(0.32);
  });
});
