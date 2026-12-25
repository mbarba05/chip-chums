import { describe, expect, it } from 'vitest';
import {
  AIRCRAFT,
  AIRCRAFT_IDS,
  AIRCRAFT_STANDS,
  CEILING,
  SKY,
  floorUnder,
  hitsBlock,
  landingSpeed,
  landingSpot,
  stepChute,
  stepFlight,
  type AircraftId,
  type FlightInput,
  type FlightPose,
  type FlightStep,
} from './aircraft';
import {
  AIRFIELD,
  AIRFIELD_WAY,
  AIRPORT_STREET,
  CASINO_FLOOR,
  HANGAR,
  HOUSES,
  LAKE,
  PARK,
  RUNWAY,
  SIDE_STREET_AREAS,
  TOWERS,
} from './layout';
import { CAR_MODELS, onRoad } from './cars';
import { isWalkable } from './movement';
import { SKYLINE } from './roofs';

const DT = 1 / 60;
const OFF: FlightInput = { throttle: 0, steer: 0, lift: 0, boost: false };
const at = (x: number, y: number, z: number, more: Partial<FlightPose> = {}): FlightPose => ({
  x,
  y,
  z,
  rotY: Math.PI / 2,
  pitch: 0,
  roll: 0,
  speed: 0,
  climb: 0,
  ...more,
});
/** Fly for a while (or till it's crashed). */
function fly(id: AircraftId, pose: FlightPose, input: Partial<FlightInput>, seconds: number) {
  let s: FlightStep = { ...pose, grounded: false };
  for (let t = 0; t < seconds && !s.crash; t += DT)
    s = stepFlight(s, { ...OFF, ...input }, AIRCRAFT[id], DT);
  return s;
}
const middle = (RUNWAY.minZ + RUNWAY.maxZ) / 2;
const start = at(RUNWAY.minX + 10, 0, middle);
const PLANES = AIRCRAFT_IDS.filter((id) => AIRCRAFT[id].kind === 'plane');

describe('flying', () => {
  it('takes off within the runway, and only once it is fast enough', () => {
    for (const id of PLANES) {
      const slow = fly(id, start, { throttle: 1, lift: 1 }, 0.8);
      expect(slow.y, id).toBe(0);
      let s: FlightStep = { ...start, grounded: true };
      while (s.grounded && s.x < RUNWAY.maxX)
        s = stepFlight(s, { ...OFF, throttle: 1, lift: 1 }, AIRCRAFT[id], DT);
      expect(s.x, id).toBeLessThan(RUNWAY.minX + 100);
      expect(fly(id, s, { throttle: 1, lift: 1 }, 4).y, id).toBeGreaterThan(15);
    }
  });

  it('flies straight and level, and a helicopter hovers, with hands off', () => {
    for (const id of PLANES) {
      const s = fly(id, at(-150, 70, middle, { speed: 25 }), {}, 6);
      expect(s.y, id).toBeCloseTo(70, 0);
      expect(s.speed, id).toBeGreaterThan(AIRCRAFT[id].takeoff);
    }
    const h = fly('heli', at(0, 60, middle), {}, 6);
    expect(h).toMatchObject({ x: 0, y: 60, z: middle });
  });

  it('lands gently if it is slow enough, and crashes if it dives in fast', () => {
    for (const id of PLANES) {
      const slow = at(-180, 25, middle, { speed: landingSpeed(AIRCRAFT[id]) - 1 });
      const s = fly(id, slow, { throttle: -1, lift: -1 }, 14);
      expect(s.crash, id).toBeUndefined();
      expect(s, id).toMatchObject({ y: 0, grounded: true });
      const fast = at(-180, 40, middle, { speed: AIRCRAFT[id].maxSpeed });
      expect(fly(id, fast, { throttle: 1, lift: -1 }, 8).crash, id).toBe(true);
    }
    expect(fly('heli', at(0, 40, middle), { lift: -1 }, 20)).toMatchObject({ y: 0, speed: 0 });
  });

  it('crashes into the side of a tower, but a helicopter can land on top of one', () => {
    const t = TOWERS.reduce((a, b) => (b.height > a.height ? b : a));
    const [x, z] = [(t.minX + t.maxX) / 2, (t.minZ + t.maxZ) / 2];
    for (const id of AIRCRAFT_IDS)
      expect(fly(id, at(t.minX - 40, 20, z, { speed: 20 }), { throttle: 1 }, 5).crash, id).toBe(
        true,
      );
    const down = fly('heli', at(x, t.height + 15, z), { lift: -1 }, 15);
    expect(down.crash).toBeUndefined();
    expect(down).toMatchObject({ y: t.height, grounded: true });
    // And off again.
    expect(fly('heli', down, { lift: 1 }, 3).y).toBeGreaterThan(t.height + 10);
  });

  it('is a splash in the lake', () => {
    expect(fly('heli', at(LAKE.x - 25, 10, LAKE.z - 15), { lift: -1 }, 10).crash).toBe(true);
  });

  it('stays in the sky: under the ceiling, and turned back at its edges', () => {
    const up = fly('stunt', at(-100, 100, 200, { speed: 40 }), { throttle: 1, lift: 1 }, 15);
    expect(up.y).toBeLessThanOrEqual(CEILING);
    for (const id of AIRCRAFT_IDS)
      for (const rotY of [0, 1.6, 3.1, -1.6]) {
        const s = fly(id, at(0, 100, 200, { rotY, speed: 30 }), { throttle: 1, boost: true }, 40);
        expect(s.x > SKY.minX && s.x < SKY.maxX && s.z > SKY.minZ && s.z < SKY.maxZ, id).toBe(true);
      }
  });

  it('never ends up inside a building, however it is flown', () => {
    let seed = 5;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const id of AIRCRAFT_IDS)
      for (let k = 0; k < 25; k++) {
        let s: FlightStep = {
          ...at(120, 50, 310, { rotY: random() * 6, speed: 15 }),
          grounded: false,
        };
        for (let i = 0; i < 40 && !s.crash; i++) {
          const pick = () => Math.floor(random() * 3) - 1;
          const input = { throttle: pick(), steer: pick(), lift: pick(), boost: random() < 0.3 };
          for (let j = 0; j < 20 && !s.crash; j++) {
            s = stepFlight(s, input, AIRCRAFT[id], 1 / 30);
            expect(hitsBlock(s.x, s.z, s.y + 0.5, 0.8)).toBe(false);
            expect(s.y).toBeGreaterThanOrEqual(floorUnder(s.x, s.z, s.y) - 1e-6);
          }
        }
      }
  });
});

describe('parachutes', () => {
  it('come down in the end, wherever they open', () => {
    for (const [x, z] of [
      [0, 0],
      [131, 290],
      [LAKE.x, LAKE.z],
      [-300, 500],
      [90, 150],
    ] as const) {
      let p: { x: number; y: number; z: number } | null = { x, y: 60, z };
      let last = p;
      for (let i = 0; p && i < 60 * 40; i++) p = stepChute((last = p), 0.3, 0.2, DT);
      expect(p, `${x},${z}`).toBeNull();
      const spot = landingSpot(last.x, last.z);
      expect(spot.far).toBeLessThan(400);
      expect(isWalkable(CASINO_FLOOR, spot.x, spot.z)).toBe(true);
      expect(
        SKYLINE.some(
          (b) => spot.x > b.minX && spot.x < b.maxX && spot.z > b.minZ && spot.z < b.maxZ,
        ),
      ).toBe(false);
    }
  });
});

describe('the north side', () => {
  const overlap = (
    a: { minX: number; maxX: number; minZ: number; maxZ: number },
    b: { minX: number; maxX: number; minZ: number; maxZ: number },
  ) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

  it('has nothing built on anything else, or on a street', () => {
    const clear = [...SIDE_STREET_AREAS, AIRFIELD, AIRFIELD_WAY];
    SKYLINE.forEach((b, i) => {
      for (const r of clear) expect(overlap(b, r), JSON.stringify(b)).toBe(false);
      for (const o of SKYLINE.slice(i + 1))
        if (b.minZ > 235) expect(overlap(b, o), JSON.stringify([b, o])).toBe(false);
    });
    expect(HANGAR.maxZ).toBeLessThan(AIRFIELD.minZ);
    expect(new Set(HOUSES.map((h) => h.id)).size).toBe(HOUSES.length);
  });

  it('can be driven to, right onto the runway', () => {
    const { at: x, from } = AIRPORT_STREET;
    for (let z = from - 10; z < middle; z += 0.5)
      expect(onRoad({ x, z, rotY: 0 }, CAR_MODELS.sedan.length), `${z}`).toBe(true);
  });

  it('has aircraft standing clear of each other, with room to get in', () => {
    for (const s of AIRCRAFT_STANDS) {
      expect(isWalkable(CASINO_FLOOR, s.x, s.z)).toBe(true);
      for (const o of AIRCRAFT_STANDS)
        if (o !== s) expect(Math.hypot(o.x - s.x, o.z - s.z)).toBeGreaterThan(12);
    }
    expect(landingSpot((PARK.minX + PARK.maxX) / 2, PARK.minZ + 4).far).toBeLessThan(3);
  });
});
