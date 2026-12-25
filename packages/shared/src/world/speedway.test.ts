import { describe, expect, it } from 'vitest';
import { CAR_MODELS, CAR_MODEL_IDS, CAR_OBSTACLES, onRoad, stepCar } from './cars';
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
  goodRace,
  RIVAL_MARGIN,
  SURFACE_PACE,
  rivalFinish,
  racePace,
  rivalPose,
  surfaceAt,
  SPEEDWAY_ROADS,
  SPEEDWAY_ROUTES,
  roadLine,
  terrainHeight,
  trackHeight,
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
      // And they finish sooner for it.
      expect(rivalFinish(t, t.rivals[0]!, 2, roadster)).toBeLessThan(
        rivalFinish(t, t.rivals[0]!, 2, bubble),
      );
    }
  });

  it('has the lead rival home just behind a good race on boost, in any car, tuned or not', () => {
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      const best = t.rivals.reduce((a, b) => (b.speed > a.speed ? b : a));
      for (const model of CAR_MODEL_IDS)
        for (const mods of [{}, { tune: 3 }] as const) {
          const car = tunedModel({ model, ...mods });
          const end = rivalFinish(t, best, 2, racePace(t, car));
          expect(end / goodRace(t, car), `${id} ${model} ${JSON.stringify(mods)}`).toBeCloseTo(
            RIVAL_MARGIN,
            2,
          );
          // Without the boost, even a car on the shortest way round is beaten.
          const flatOut = (t.laps * t.length * 0.93) / (car.maxSpeed * SURFACE_PACE[t.surface]);
          expect(end).toBeLessThan(flatOut);
        }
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
