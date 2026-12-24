import { describe, expect, it } from 'vitest';
import {
  BETTING_MS,
  RACE_CYCLE_MS,
  RUNNERS,
  fieldFor,
  runRace,
  type RaceRun,
} from '../horses/horses';
import {
  BARN_JOIN,
  CHIP_DOWNS,
  DOWNS_BARN,
  CASINO_BACK,
  DOWNS_DOOR,
  DOWNS_PATH,
  DOWNS_LAP,
  DOWNS_FINISH,
  DOWNS_OBSTACLES,
  DOWNS_POLES,
  DOWNS_RAILS,
  DOWNS_STAND,
  DOWNS_TRACK,
  downsPoint,
  downsRacing,
  gateAway,
  horsePose,
  laneOffset,
} from './downs';
import { CASINO_FLOOR, HOUSES, HOUSE_DEPTH, HOUSE_WIDTH } from './layout';
import { heightAt, isWalkable, stepMovement } from './movement';
import { STAND_SEATS, standRect } from './speedway';

const area = CASINO_FLOOR;
const race = 1000;
const start = race * RACE_CYCLE_MS;
const gates = start + BETTING_MS;
const run: RaceRun = runRace('downs-test-seed', fieldFor(race));
const inside = (
  r: { minX: number; maxX: number; minZ: number; maxZ: number },
  x: number,
  z: number,
) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;

describe('Chip Downs', () => {
  it('runs a joined-up lap: each point a step from the last, back to the line', () => {
    let last = downsPoint(0);
    for (let s = 0.5; s <= DOWNS_LAP; s += 0.5) {
      const p = downsPoint(s);
      expect(Math.hypot(p.x - last.x, p.z - last.z), `at ${s}`).toBeCloseTo(0.5, 1);
      last = p;
    }
    const line = downsPoint(DOWNS_LAP);
    expect(line.x).toBeCloseTo(DOWNS_TRACK.finishX);
    expect(line.z).toBeCloseTo(DOWNS_TRACK.z + DOWNS_TRACK.radius);
  });

  it('faces each point along the way it runs', () => {
    for (let s = 0; s < DOWNS_LAP; s += 3) {
      const p = downsPoint(s);
      const q = downsPoint(s + 0.05);
      const heading = Math.atan2(q.x - p.x, q.z - p.z);
      const diff = Math.atan2(Math.sin(heading - p.rotY), Math.cos(heading - p.rotY));
      expect(Math.abs(diff), `at ${s}`).toBeLessThan(0.01);
    }
  });

  it('keeps the whole track, rails and all, inside the lot, with the lot walkable', () => {
    for (let s = 0; s < DOWNS_LAP; s += 1)
      for (const off of [-DOWNS_TRACK.width / 2 - 1, 0, DOWNS_TRACK.width / 2 + 1]) {
        const p = downsPoint(s, off);
        expect(inside(CHIP_DOWNS, p.x, p.z), `${s}, ${off}`).toBe(true);
        // (But for the finish gantry's post, and the poles marking the quarters.)
        if ([DOWNS_FINISH, ...DOWNS_POLES].some((o) => Math.hypot(p.x - o.x, p.z - o.z) < o.r))
          continue;
        expect(isWalkable(area, p.x, p.z), `${s}, ${off}`).toBe(true);
      }
  });

  it('has solid rails, open only at the starting gate and the barn path', () => {
    // Past the line either way, as far as the gate gap (well inside it, or well clear of it).
    const fromLine = (s: number) => Math.min(s, DOWNS_LAP - s);
    for (let s = 0; s < DOWNS_LAP; s += 0.5) {
      const inner = downsPoint(s, DOWNS_RAILS.inner);
      const g = fromLine(s) - DOWNS_RAILS.gateGap;
      if (Math.abs(g) > 0.5) expect(isWalkable(area, inner.x, inner.z), `inner ${s}`).toBe(g < 0);
      const outer = downsPoint(s, DOWNS_RAILS.outer);
      const b = Math.abs(s - BARN_JOIN) - DOWNS_RAILS.barnGap;
      if (Math.abs(b) > 0.5) expect(isWalkable(area, outer.x, outer.z), `outer ${s}`).toBe(b < 0);
    }
    // Walking straight at the rail from the stand stops at it.
    const from = downsPoint(DOWNS_LAP / 4, DOWNS_RAILS.outer + 1.5);
    const to = downsPoint(DOWNS_LAP / 4, 0);
    let at = { x: from.x, z: from.z, level: 0 };
    for (let i = 0; i < 40; i++)
      at = stepMovement(area, at.x, at.z, (to.x - from.x) / 20, (to.z - from.z) / 20, 0);
    expect(Math.hypot(at.x - to.x, at.z - to.z)).toBeGreaterThan(1);
  });

  it('puts the grandstand behind the home straight, inside the lot, with seats to sit on', () => {
    const stand = standRect(DOWNS_STAND);
    expect(stand.minZ).toBeGreaterThan(DOWNS_TRACK.z + DOWNS_TRACK.radius + DOWNS_TRACK.width / 2);
    for (const [x, z] of [
      [stand.minX, stand.minZ],
      [stand.maxX, stand.maxZ],
    ])
      expect(inside(CHIP_DOWNS, x!, z!)).toBe(true);
    const seats = STAND_SEATS.filter((s) => s.id.startsWith('stand-downs-'));
    expect(seats.length).toBeGreaterThan(100);
    for (const seat of seats) expect(seat.rotY).toBe(Math.PI);
    // The rows step up: the back row is higher than the front.
    const x = DOWNS_TRACK.finishX;
    expect(heightAt(area, x, stand.maxZ - 0.3, 0)).toBeGreaterThan(
      heightAt(area, x, stand.minZ + 0.3, 0),
    );
  });

  it("is out the casino's back door: walk from the main floor straight through to the lot", () => {
    expect(CASINO_BACK).toBe(area.bounds.minZ);
    for (const x of [DOWNS_PATH.minX + 0.1, DOWNS_DOOR.x, DOWNS_PATH.maxX - 0.1])
      for (let z = area.bounds.minZ + 3; z > CHIP_DOWNS.maxZ - 2; z -= 0.25)
        expect(isWalkable(area, x, z), `${x}, ${z}`).toBe(true);
    // Through the wall only at the door: either side of it is wall.
    const wall = area.bounds.minZ - 1;
    expect(isWalkable(area, DOWNS_DOOR.x - DOWNS_DOOR.width / 2 - 0.5, wall)).toBe(false);
    expect(isWalkable(area, DOWNS_DOOR.x + DOWNS_DOOR.width / 2 + 0.5, wall)).toBe(false);
    // Nothing in the way on the casino side: the cashier\'s counter is clear of the door.
    for (const o of area.obstacles.filter((o) => !o.level))
      expect(
        o.x + o.r < DOWNS_PATH.minX ||
          o.x - o.r > DOWNS_PATH.maxX ||
          o.z + o.r < CASINO_BACK - 1 ||
          o.z - o.r > CASINO_BACK + 2,
      ).toBe(true);
    // It comes out past the end of the grandstand, not into the back of it.
    expect(DOWNS_PATH.minX).toBeGreaterThan(DOWNS_STAND.to + 1);
  });

  it('sits behind the casino, clear of the building and its wings', () => {
    const rooms = [area.bounds, ...(area.wings ?? []).map((w) => w.bounds)];
    for (const r of rooms) {
      expect(CHIP_DOWNS.maxZ).toBeLessThan(r.minZ - 3);
      expect(DOWNS_BARN.maxZ).toBeLessThan(r.minZ - 3);
    }
  });

  it('stays clear of the houses, and keeps the barn and the tote board out of the way', () => {
    for (const h of HOUSES) {
      const half = Math.max(HOUSE_WIDTH, HOUSE_DEPTH) / 2;
      for (const r of [CHIP_DOWNS, DOWNS_PATH]) {
        const apart =
          h.x + half < r.minX || h.x - half > r.maxX || h.z + half < r.minZ || h.z - half > r.maxZ;
        expect(apart, `${h.id}`).toBe(true);
      }
    }
    expect(DOWNS_BARN.maxX).toBeLessThanOrEqual(CHIP_DOWNS.minX);
    for (const post of DOWNS_OBSTACLES) {
      expect(isWalkable(area, post.x, post.z)).toBe(false);
      // In the infield, off the dirt.
      expect(Math.abs(post.z - DOWNS_TRACK.z)).toBeLessThan(
        DOWNS_TRACK.radius - DOWNS_TRACK.width / 2 - post.r,
      );
    }
  });

  it('keeps the field in the barn till they walk out, then has them waiting in the gate', () => {
    for (let r = 0; r < RUNNERS; r++) {
      expect(horsePose(race, r, null, start + 1000)).toBeNull();
      const waiting = horsePose(race, r, null, gates - 1000)!;
      const gate = downsPoint(0, laneOffset(r));
      expect(waiting.speed).toBe(0);
      expect(waiting.x).toBeCloseTo(gate.x);
      expect(waiting.z).toBeCloseTo(gate.z);
      expect(waiting.rotY).toBeCloseTo(gate.rotY);
    }
    // Walking out: off the track at first, then back along the home straight, the wrong way.
    const out = horsePose(race, 0, null, start + 14_000)!;
    expect(out.x).toBeLessThan(DOWNS_TRACK.x - DOWNS_TRACK.halfStraight - DOWNS_TRACK.radius);
    const parade = horsePose(race, 0, null, start + 30_000)!;
    expect(parade.speed).toBeGreaterThan(0);
    expect(Math.cos(parade.rotY - downsPoint(0).rotY)).toBeCloseTo(-1);
  });

  it('holds them in the gate if the race is late being revealed', () => {
    const late = horsePose(race, 2, null, gates + 3000)!;
    expect(late.speed).toBe(0);
    expect(late.x).toBeCloseTo(downsPoint(0, laneOffset(2)).x);
  });

  it('runs the race as drawn: the winner reaches the line first', () => {
    const [winner, second] = run.order;
    const at = gates + run.times[winner!]! + 50;
    const lead = horsePose(race, winner!, run, at)!;
    const next = horsePose(race, second!, run, at)!;
    // Just past the line, heading on west; second is still short of it (east of it).
    expect(lead.x).toBeLessThan(DOWNS_TRACK.finishX);
    expect(next.x).toBeGreaterThan(DOWNS_TRACK.finishX);
    // Halfway, they're all galloping, a long way from the gate.
    for (let r = 0; r < RUNNERS; r++) {
      const mid = horsePose(race, r, run, gates + 9000)!;
      expect(mid.speed).toBeGreaterThan(5);
      const line = downsPoint(0);
      expect(Math.hypot(mid.x - line.x, mid.z - line.z)).toBeGreaterThan(20);
    }
  });

  it('pulls them up after the line and walks them back into the barn before the next field', () => {
    for (let r = 0; r < RUNNERS; r++) {
      const easing = horsePose(race, r, run, gates + run.times[r]! + 2000)!;
      expect(easing.speed).toBeLessThan(8);
      expect(easing.speed).toBeGreaterThan(1.7);
      // Gone by the time the next field starts out.
      expect(horsePose(race, r, run, start + RACE_CYCLE_MS + 12_000)).toBeNull();
      // Through the barn's path from where it leaves the track.
      const join = downsPoint(BARN_JOIN, laneOffset(r));
      let saw = false;
      for (let t = gates + run.times[r]!; t < start + RACE_CYCLE_MS + 12_000; t += 100) {
        const p = horsePose(race, r, run, t);
        if (p && p.x < join.x - 1) saw = true;
      }
      expect(saw).toBe(true);
    }
  });

  it('rolls the starting gate off the track for the race and back for the next', () => {
    expect(gateAway(race, gates - 1000)).toBe(0);
    expect(gateAway(race, gates + 10_000)).toBe(1);
    expect(gateAway(race, start + RACE_CYCLE_MS - 1)).toBeCloseTo(0, 2);
    expect(downsRacing(race, gates + 1000)).toBe(true);
    expect(downsRacing(race, gates - 1000)).toBe(false);
  });
});
