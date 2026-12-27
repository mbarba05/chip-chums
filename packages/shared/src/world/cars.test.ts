import { describe, expect, it } from 'vitest';
import { LOBBY_CAPACITY } from '../protocol/messages';
import {
  BOOST,
  CAR_MODELS,
  CAR_MODEL_IDS,
  CRASH_SPEED,
  PARKING_SPOTS,
  STREET_CARS,
  REVERSE,
  carHull,
  exitSpots,
  hitsObstacle,
  onRoad,
  stepCar,
  type CarPose,
} from './cars';
import {
  BIRCH_STREET,
  CASINO_FLOOR,
  HOUSES,
  LANE_ROAD,
  MAIL_TRUCK_SPOT,
  MAPLE_LANE,
  MOD_SHOP_SPOT,
  OAK_STREET,
  ROAD,
  STREET,
  STREET_LAMPS,
} from './layout';
import { GRASS_PACE } from './grass';
import { isWalkable } from './movement';

const sedan = CAR_MODELS.sedan;
const east: CarPose = { x: 0, z: (ROAD.minZ + ROAD.maxZ) / 2, rotY: Math.PI / 2, speed: 0 };
const gas = { throttle: 1, steer: 0, boost: false };
const idle = { throttle: 0, steer: 0, boost: false };
function drive(
  pose: CarPose,
  input: typeof gas,
  seconds: number,
  others: Parameters<typeof stepCar>[4] = [],
) {
  for (let t = 0; t < seconds; t += 1 / 60) pose = stepCar(pose, input, sedan, 1 / 60, others);
  return pose;
}

describe('driving', () => {
  it('speeds up to the top speed (a bit more with boost) and coasts to a stop', () => {
    const fast = drive(east, gas, 5);
    expect(fast.speed).toBeCloseTo(sedan.maxSpeed, 5);
    expect(fast.x).toBeGreaterThan(40);
    expect(drive(east, { ...gas, boost: true }, 5).speed).toBeCloseTo(sedan.maxSpeed * BOOST, 5);
    expect(drive(fast, idle, 6).speed).toBe(0);
  });

  it('brakes hard, then reverses slowly', () => {
    const fast = drive(east, gas, 3);
    const braking = drive(fast, { ...gas, throttle: -1 }, 0.5);
    expect(braking.speed).toBeLessThan(fast.speed - sedan.accel);
    const back = drive(east, { ...gas, throttle: -1 }, 5);
    expect(back.speed).toBeCloseTo(-sedan.maxSpeed * REVERSE, 5);
    expect(back.x).toBeLessThan(0);
  });

  it('steers only while moving, and the other way in reverse', () => {
    const left = { ...gas, steer: 1 };
    expect(drive(east, { ...idle, steer: 1 }, 1).rotY).toBe(east.rotY);
    expect(drive(east, left, 1).rotY).toBeGreaterThan(east.rotY);
    expect(drive(east, { ...left, throttle: -1 }, 1).rotY).toBeLessThan(east.rotY);
  });

  it('drives over the grass beside a street, a bit slower, and round behind the houses', () => {
    // Two houses next door to each other, and the gap between them.
    const [a, b] = HOUSES.filter((h) => h.street === 'birch' && h.x > 8).sort((p, q) => p.z - q.z);
    const gap = { x: a!.x, z: (a!.z + b!.z) / 2, rotY: Math.PI / 2 };
    expect(onRoad(gap, sedan.length)).toBe(true);
    expect(onRoad({ ...gap, z: a!.z }, sedan.length)).toBe(false);
    let car: CarPose = { ...gap, x: a!.x - 3, speed: 0 };
    let fastest = 0;
    for (let i = 0; i < 120; i++) {
      car = stepCar(car, { throttle: 1, steer: 0, boost: false }, sedan, 1 / 60);
      fastest = Math.max(fastest, car.speed);
    }
    expect(car.x).toBeGreaterThan(a!.x + 5);
    expect(fastest).toBeLessThanOrEqual(sedan.maxSpeed * GRASS_PACE + 0.2);
  });

  it('drives up onto the sidewalk, but stops at the edge of the street', () => {
    const north: CarPose = { ...east, rotY: Math.PI };
    const stopped = drive(north, gas, 3);
    expect(onRoad(stopped, sedan.length)).toBe(true);
    expect(stopped.z).toBeLessThan(ROAD.minZ - 2);
    expect(stopped.z).toBeGreaterThan(STREET.minZ);
  });

  it('crashes into a lamp post: stops dead, and says how hard it hit', () => {
    const lamp = STREET_LAMPS.find((l) => l.x === 28 && l.z < ROAD.minZ)!;
    let pose: CarPose = { x: 2, z: lamp.z, rotY: Math.PI / 2, speed: 0 };
    let crash: number | undefined;
    for (let t = 0; t < 4 && !crash; t += 1 / 60) {
      const step = stepCar(pose, gas, sedan, 1 / 60);
      crash = step.crash;
      pose = step;
    }
    expect(crash).toBeGreaterThanOrEqual(CRASH_SPEED);
    expect(pose.speed).toBe(0);
    expect(pose.x).toBeLessThan(lamp.x);
  });

  it('nudges past a lamp post at a crawl without a crash', () => {
    const lamp = STREET_LAMPS.find((l) => l.x === 28 && l.z < ROAD.minZ)!;
    const crawl = { throttle: 0.05, steer: 0, boost: false };
    let pose: CarPose = { x: 10, z: lamp.z, rotY: Math.PI / 2, speed: 1 };
    for (let t = 0; t < 2; t += 1 / 60) {
      const step = stepCar(pose, crawl, sedan, 1 / 60);
      expect(step.crash).toBeUndefined();
      pose = { ...step, speed: Math.min(step.speed, 1) };
    }
  });

  it('bumps into other cars instead of driving through them', () => {
    const parked = carHull({ x: 10, z: east.z, rotY: east.rotY }, sedan.length);
    const after = drive(east, gas, 3, [parked]);
    expect(after.x).toBeLessThan(10 - sedan.length + 0.1);
  });

  it('parks every model on the road in every parking spot', () => {
    for (const id of CAR_MODEL_IDS)
      for (const spot of PARKING_SPOTS) expect(onRoad(spot, CAR_MODELS[id].length)).toBe(true);
  });

  it('lets every car into the mod shop and out again, past no parked cars', () => {
    const out = { x: MOD_SHOP_SPOT.x, z: STREET.minZ + 4 };
    for (const id of CAR_MODEL_IDS)
      for (let z = MOD_SHOP_SPOT.z; z <= ROAD.minZ + 2; z += 0.25)
        for (const rotY of [0, Math.PI]) {
          const at = { x: MOD_SHOP_SPOT.x, z, rotY };
          expect(onRoad(at, CAR_MODELS[id].length) && !hitsObstacle(at, 5.6), `${id} ${z}`).toBe(
            true,
          );
        }
    for (const p of PARKING_SPOTS) expect(Math.abs(p.x - out.x)).toBeGreaterThan(6);
    // And there's room to get out, inside.
    expect(
      exitSpots({ ...MOD_SHOP_SPOT, rotY: Math.PI }).some((p) =>
        isWalkable(CASINO_FLOOR, p.x, p.z),
      ),
    ).toBe(true);
  });

  it('has a spot for the car of everyone a lobby holds, clear of each other and all else', () => {
    expect(PARKING_SPOTS.length).toBeGreaterThanOrEqual(LOBBY_CAPACITY);
    const long = Math.max(...CAR_MODEL_IDS.map((id) => CAR_MODELS[id].length));
    PARKING_SPOTS.forEach((p, i) => {
      expect(hitsObstacle(p, long), `${p.x}`).toBe(false);
      for (const other of [...PARKING_SPOTS.slice(i + 1), ...STREET_CARS])
        for (const a of carHull(p, 5))
          for (const b of carHull(other, 5))
            expect(Math.hypot(a.x - b.x, a.z - b.z), `${p.x}`).toBeGreaterThan(a.r + b.r);
    });
  });

  it('lets the driver out onto the sidewalk from a parked car', () => {
    const spot = PARKING_SPOTS[0]!;
    expect(exitSpots(spot).some((p) => isWalkable(CASINO_FLOOR, p.x, p.z))).toBe(true);
  });
});

describe('parked cars', () => {
  it('face the way their side of the road drives (traffic keeps right)', () => {
    // Each street's middle line: along x at some z, or along z at some x.
    const streets = [
      { along: 'x', at: (ROAD.minZ + ROAD.maxZ) / 2 },
      { along: 'x', at: OAK_STREET.at },
      { along: 'z', at: BIRCH_STREET.at, minZ: OAK_STREET.at },
      { along: 'z', at: MAPLE_LANE.x },
    ] as const;
    for (const car of [
      ...STREET_CARS,
      ...PARKING_SPOTS.map((p, i) => ({ id: `spot-${i}`, ...p })),
    ]) {
      const off = (s: (typeof streets)[number]) => (s.along === 'x' ? car.z : car.x) - s.at;
      const here = streets.filter((s) => !('minZ' in s) || car.z >= s.minZ);
      const street = here.reduce((a, b) => (Math.abs(off(b)) < Math.abs(off(a)) ? b : a));
      // The car's right-hand side points to its curb.
      const right = { x: -Math.cos(car.rotY), z: Math.sin(car.rotY) };
      const toCurb = Math.sign(off(street));
      const dot = street.along === 'x' ? right.z * toCurb : right.x * toCurb;
      expect(dot, car.id).toBeGreaterThan(0.99);
    }
  });
});

describe('the mail truck', () => {
  it('drives out of the post office bay and turns onto Oak Street, either way', () => {
    const truck = CAR_MODELS.mailtruck;
    for (const steer of [-1, 1]) {
      let pose: CarPose = { ...MAIL_TRUCK_SPOT, speed: 0 };
      for (let t = 0; t < 3.5; t += 1 / 60) {
        const turning = pose.z > OAK_STREET.at - 6;
        pose = stepCar(
          pose,
          { throttle: 0.6, steer: turning ? steer : 0, boost: false },
          truck,
          1 / 60,
        );
      }
      // Out on Oak Street, heading along it.
      expect(pose.z, `steer ${steer}`).toBeGreaterThan(OAK_STREET.at - LANE_ROAD / 2);
      expect(Math.abs(pose.x - MAIL_TRUCK_SPOT.x), `steer ${steer}`).toBeGreaterThan(5);
    }
  });
});
