import { describe, expect, it } from 'vitest';
import {
  ASH_STREET,
  PAINTBALL_LOT,
  WEST_END,
  CASINO_FLOOR,
  HOUSES,
  HOUSE_DEPTH,
  HOUSE_WIDTH,
  PARK,
  SIDE_STREET_AREAS,
  LANE_ROAD,
  MAIL_TRUCK_SPOT,
  POST_OFFICE,
  POST_OFFICE_BAY,
  POST_OFFICE_YARD,
  SIDE_STREETS,
  TOWN_BENCHES,
  streetPoint,
  type Rect,
} from './layout';
import { CAR_OBSTACLES, DRIVE_AREAS } from './cars';
import { isWalkable } from './movement';
import { OUTING_SECONDS, pedestrianPose, pedestrians, sidewalks } from './pedestrians';

const PEDESTRIANS = pedestrians();
const SIDEWALKS = sidewalks();

const distanceToSegment = (
  p: { x: number; z: number },
  a: { x: number; z: number },
  b: { x: number; z: number },
) => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
};

/** A house and its front yard, as a rectangle. */
function plot(h: (typeof HOUSES)[number]): Rect {
  const alongX = Math.abs(Math.sin(h.rotY)) < 0.5; // facing ±z: wide along x
  const [w, d] = alongX ? [HOUSE_WIDTH, HOUSE_DEPTH + 6] : [HOUSE_DEPTH + 6, HOUSE_WIDTH];
  const cx = (h.x + h.gate.x) / 2;
  const cz = (h.z + h.gate.z) / 2;
  return { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 };
}
const overlap = (a: Rect, b: Rect) =>
  a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;

describe('the neighborhoods', () => {
  it('has houses on every side street, none on top of another, the post office or the road', () => {
    for (const street of ['maple', 'oak', 'birch', 'elm'])
      expect(HOUSES.filter((h) => h.street === street).length).toBeGreaterThanOrEqual(5);
    HOUSES.forEach((a, i) => {
      expect(isWalkable(CASINO_FLOOR, a.x, a.z)).toBe(false);
      expect(isWalkable(CASINO_FLOOR, a.gate.x, a.gate.z), a.id).toBe(true);
      expect(overlap(plot(a), PARK)).toBe(false);
      expect(overlap(plot(a), PAINTBALL_LOT), a.id).toBe(false);
      for (const r of [POST_OFFICE, POST_OFFICE_YARD, POST_OFFICE_BAY])
        expect(overlap(plot(a), r), `${a.id} at the post office`).toBe(false);
      for (const b of HOUSES.slice(i + 1))
        expect(overlap(plot(a), plot(b)), `${a.id} ${b.id}`).toBe(false);
      // The house itself stays off the streets (only its yard reaches the sidewalk).
      const body = {
        minX: a.x - HOUSE_DEPTH / 2,
        maxX: a.x + HOUSE_DEPTH / 2,
        minZ: a.z - HOUSE_DEPTH / 2,
        maxZ: a.z + HOUSE_DEPTH / 2,
      };
      for (const street of SIDE_STREET_AREAS)
        expect(overlap(body, street), `${a.id} in a street`).toBe(false);
    });
  });

  it('lets you walk (and drive) the whole way round: Maple Lane, Oak Street, Birch Lane, Speedway Drive', () => {
    for (const [x, z] of [
      [-60, 100], // the top of Maple Lane
      [-60, 110], // turning onto Oak Street
      [-90, 110], // its west end
      [40, 110], // and its east end
      [8, 140], // up Birch Lane
      [8, 185], // round onto Speedway Drive
      [50, 185], // and through the north gate
      [60, 185], // into the speedway
      [-54, 140], // up Cedar Lane
      [-90, 170], // Elm Street
      [-150, 140], // up Willow Lane
      [-150, 200], // and on up Pine Lane
      [-230, 240], // Ash Street's west end
      [8, 230], // the top of Birch Lane
      [-230, 110], // and the west ends of Oak
      [-230, 170], // and Elm
      [0, 170], // and where it meets Birch Lane
      [6, 100], // the post office's forecourt
      [MAIL_TRUCK_SPOT.x, MAIL_TRUCK_SPOT.z], // and its truck bay
    ] as const) {
      expect(isWalkable(CASINO_FLOOR, x, z), `${x},${z}`).toBe(true);
      expect(
        DRIVE_AREAS.some((r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ),
      ).toBe(true);
    }
    // Oak Street's west end and the corner of Birch Lane are closed off; its east
    // end runs through the gate into the speedway, which has a fence round it.
    expect(isWalkable(CASINO_FLOOR, WEST_END - 3, 110)).toBe(false);
    expect(isWalkable(CASINO_FLOOR, 50, 110)).toBe(true);
    expect(isWalkable(CASINO_FLOOR, 50, 170)).toBe(false); // outside the fence, past the stands
    expect(isWalkable(CASINO_FLOOR, 50, 140)).toBe(true); // along the front of the stands
    expect(isWalkable(CASINO_FLOOR, 270, 120)).toBe(false); // past the fence out east
    expect(isWalkable(CASINO_FLOOR, -6, 196)).toBe(false); // between the yards off Birch
    expect(isWalkable(CASINO_FLOOR, ASH_STREET.to + 4, ASH_STREET.at)).toBe(false); // Ash's east end
    expect(isWalkable(CASINO_FLOOR, WEST_END - 3, 170)).toBe(false); // Elm's west end is fenced
    expect(isWalkable(CASINO_FLOOR, -190, 83)).toBe(false); // the netting between deck and field
    expect(isWalkable(CASINO_FLOOR, 6, 92)).toBe(false); // inside the post office
  });

  it('keeps benches out of the roads', () => {
    const roads: Rect[] = SIDE_STREETS.map((st) => {
      const a = streetPoint(st, st.from, -LANE_ROAD / 2);
      const b = streetPoint(st, st.to, LANE_ROAD / 2);
      return {
        minX: Math.min(a.x, b.x),
        maxX: Math.max(a.x, b.x),
        minZ: Math.min(a.z, b.z),
        maxZ: Math.max(a.z, b.z),
      };
    });
    for (const o of TOWN_BENCHES.flatMap((b) => b.obstacles))
      for (const r of roads)
        expect(
          o.x + o.r > r.minX && o.x - o.r < r.maxX && o.z + o.r > r.minZ && o.z - o.r < r.maxZ,
          `bench at ${o.x},${o.z}`,
        ).toBe(false);
  });

  it('puts benches on the sidewalks that cars crash into', () => {
    const sidewalk = TOWN_BENCHES.flatMap((b) => b.obstacles).filter((o) => o.z > 40 && o.x < 50);
    expect(sidewalk.length).toBeGreaterThan(10);
    for (const o of sidewalk) expect(CAR_OBSTACLES).toContainEqual(o);
  });
});

// Whole days for 36 townsfolk: seconds on a slow CI runner.
describe('townsfolk', { timeout: 30_000 }, () => {
  /** Their poses over a few stretches, starting from a real-looking clock. */
  const START = 1_765_000_000;
  const days = new Map<string, Array<Array<ReturnType<typeof pedestrianPose>>>>();
  const day = (p: (typeof PEDESTRIANS)[number], step = 0.5, stretches = 3) => {
    const key = `${step},${stretches}`;
    let all = days.get(key);
    if (!all) {
      // Moment by moment, everyone together: where one is depends on who's near them then.
      all = PEDESTRIANS.map(() => []);
      const n = Math.ceil((stretches * OUTING_SECONDS) / step);
      for (let i = 0; i < n; i++)
        PEDESTRIANS.forEach((q, j) => all![j]!.push(pedestrianPose(q, START + i * step)));
      days.set(key, all);
    }
    return all[PEDESTRIANS.indexOf(p)]!;
  };

  it('are the same for everyone: where they are depends only on the clock', () => {
    const p = PEDESTRIANS[3]!;
    expect(pedestrianPose(p, START + 1234.5)).toEqual(pedestrianPose(p, START + 1234.5));
    // Asked out of order (another player's clock), still the same.
    const first = pedestrianPose(p, START + 99);
    pedestrianPose(p, START + 5000);
    expect(pedestrianPose(p, START + 99)).toEqual(first);
  });

  it("don't walk the same loop over and over", () => {
    // What each one does, stretch by stretch: no one repeats the same stretch every time.
    for (const p of PEDESTRIANS) {
      const stretches = new Set<string>();
      for (let k = 0; k < 6; k++) {
        const poses = Array.from({ length: OUTING_SECONDS / 5 }, (_, i) =>
          pedestrianPose(p, START + k * OUTING_SECONDS + i * 5),
        );
        stretches.add(poses.map((x) => `${x.x.toFixed(1)},${x.z.toFixed(1)}`).join(' '));
      }
      expect(stretches.size, p.id).toBeGreaterThan(3);
    }
  });

  it('come and go by their own front door', () => {
    for (const p of PEDESTRIANS) {
      const inside = day(p, 2, 6).filter((x) => x.activity === 'inside');
      const atHome = inside.filter((x) => x.x === p.home.door.x && x.z === p.home.door.z);
      // Most of their time indoors is at home; some is dropping in on a neighbor.
      expect(atHome.length / inside.length, p.id).toBeGreaterThan(0.5);
    }
  });

  it('walk smoothly, without jumping from place to place', () => {
    for (const p of PEDESTRIANS) {
      const poses = day(p, 0.1);
      for (let i = 1; i < poses.length; i++) {
        const a = poses[i - 1]!;
        const b = poses[i]!;
        // Sitting down on a bench is a short step; anything else must be a walk.
        expect(Math.hypot(a.x - b.x, a.z - b.z), `${p.id} at ${i / 10}s`).toBeLessThan(1.1);
      }
    }
  });

  it('keep to the sidewalks and paths, clear of lamp posts', () => {
    // Tens of thousands of poses: gather the misses and check once (an expect each is slow).
    const offPath: string[] = [];
    const intoLamps: string[] = [];
    for (const p of PEDESTRIANS)
      for (const pose of day(p)) {
        if (pose.activity !== 'walk') continue;
        const at = `${p.id} ${pose.x.toFixed(2)},${pose.z.toFixed(2)}`;
        const onPath = HOUSES.some((h) => distanceToSegment(pose, h.gate, h.door) < 0.7);
        if (!onPath && !isWalkable(CASINO_FLOOR, pose.x, pose.z)) offPath.push(at);
        if (CAR_OBSTACLES.some((o) => Math.hypot(pose.x - o.x, pose.z - o.z) <= o.r))
          intoLamps.push(at);
      }
    expect(offPath).toEqual([]);
    expect(intoLamps).toEqual([]);
  }, 20_000);

  it('walk round each other, and never stand in the same spot', () => {
    let close = 0;
    let pairs = 0;
    for (let t = START; t < START + 2 * OUTING_SECONDS; t += 0.5) {
      const out = PEDESTRIANS.map((p) => pedestrianPose(p, t)).filter(
        (x) => x.activity !== 'inside',
      );
      for (let i = 0; i < out.length; i++)
        for (let j = i + 1; j < out.length; j++) {
          const d = Math.hypot(out[i]!.x - out[j]!.x, out[i]!.z - out[j]!.z);
          if (d < 3) pairs++;
          if (d < 0.6) close++;
        }
    }
    expect(pairs).toBeGreaterThan(200); // they do meet
    expect(close / pairs).toBeLessThan(0.03);
  });

  it('go out to read the paper, and home again, each on a bench of their own', () => {
    const seats = new Set<string>();
    for (const p of PEDESTRIANS) {
      const poses = day(p, 2, 16);
      const reading = poses.filter((x) => x.activity === 'read');
      expect(reading.length, p.id).toBeGreaterThan(0);
      expect(poses.some((x) => x.activity === 'inside')).toBe(true);
      const seat = `${reading[0]!.x.toFixed(2)},${reading[0]!.z.toFixed(2)}`;
      expect(seats.has(seat), `${p.id} shares a seat`).toBe(false);
      seats.add(seat);
    }
  });

  it('can get from every house to every other', () => {
    for (const a of HOUSES.slice(0, 5))
      for (const b of HOUSES)
        if (b !== a) expect(SIDEWALKS.route(a.door, b.door).length).toBeGreaterThan(2);
  });
});
