import { describe, expect, it } from 'vitest';
import { CAR_MODELS, CAR_MODEL_IDS, STREET_CARS, hitsObstacle, onRoad } from './cars';
import { CASINO_FLOOR, ROAD, VALET_DRIVE, VALET_LOT } from './layout';
import { isWalkable } from './movement';
import {
  VALET_BAYS,
  VALET_CURBS,
  VALET_DENT,
  VALET_MAX_TIP,
  VALET_PAR_MS,
  VALET_WAIT_SPOT,
  alongRoute,
  arrivalRoute,
  atValetPickup,
  VALET_PICKUP,
  departureRoute,
  valetGap,
  bayAt,
  valetTip,
  wornLook,
  JOB_IDS,
  JOB_UNIFORMS,
} from './jobs';
import { avatarSchema, type Avatar } from '../protocol/messages';

// The longest car a guest might arrive in (work trucks stay with their jobs, off the valet lot).
const longest = Math.max(...CAR_MODEL_IDS.map((id) => CAR_MODELS[id].length));

describe('the valet lot', () => {
  it('has room in every bay, and at the curb, for the longest car', () => {
    for (const b of [...VALET_BAYS, ...VALET_CURBS]) expect(onRoad(b, longest)).toBe(true);
  });

  it('can be driven into, from the street straight back into every bay', () => {
    for (const b of VALET_BAYS)
      for (let z = ROAD.minZ + 1.3; z >= b.z; z -= 0.25)
        expect(onRoad({ x: b.x, z, rotY: Math.PI }, longest), `bay ${b.number} at z ${z}`).toBe(
          true,
        );
  });

  it('knows a car parked straight in a bay, either way round, and not one parked askew', () => {
    const b = VALET_BAYS[1]!;
    expect(bayAt(b)?.number).toBe(2);
    expect(bayAt({ ...b, rotY: 0, x: b.x + 0.5 })?.number).toBe(2);
    expect(bayAt({ ...b, rotY: Math.PI / 2 })).toBeUndefined();
    expect(bayAt({ ...b, x: b.x + 1.6 })).toBeUndefined();
  });

  it('takes a fetched car in the valet pick-up across the road, facing east with the traffic, and nowhere else', () => {
    const street = {
      x: (VALET_PICKUP.minX + VALET_PICKUP.maxX) / 2,
      z: ROAD.maxZ - 1.6,
      rotY: Math.PI / 2,
    };
    expect(onRoad(street, longest)).toBe(true);
    expect(hitsObstacle(street, longest)).toBe(false);
    expect(atValetPickup(street)).toBe(true);
    expect(atValetPickup({ ...street, rotY: -Math.PI / 2 })).toBe(false); // against the traffic
    // Nothing parked in it.
    for (const car of STREET_CARS)
      expect(
        car.x < VALET_PICKUP.minX - 3 ||
          car.x > VALET_PICKUP.maxX + 3 ||
          car.z < VALET_PICKUP.minZ - 1,
        car.id,
      ).toBe(true);
    // A valet out of the lot heading east, in the far lane, just drives straight in.
    for (let x = VALET_LOT.maxX; x <= street.x; x += 0.5) {
      const p = {
        x,
        z: Math.min(ROAD.maxZ - 3.4 + Math.max(0, x - (street.x - 8)) * 0.2, street.z),
        rotY: Math.PI / 2,
      };
      expect(onRoad(p, longest)).toBe(true);
      expect(hitsObstacle(p, longest), `at ${x}`).toBe(false);
    }
    // Not at the doors, where guests pull in to be valeted.
    for (const curb of VALET_CURBS) expect(atValetPickup(curb)).toBe(false);
    // Clear of the drive's mouths: arriving and departing guests never pass through it.
    expect(VALET_PICKUP.maxX).toBeLessThan(VALET_DRIVE.x - VALET_DRIVE.rx);
    // Room for two cars.
    expect(VALET_PICKUP.maxX - VALET_PICKUP.minX).toBeGreaterThan(2 * longest);
    // The guest drives straight off east from there, staying on the road.
    const route = departureRoute(street);
    for (let d = 0; ; d += 0.5) {
      const p = alongRoute(route, d);
      expect(onRoad(p, longest)).toBe(true);
      expect(hitsObstacle(p, longest)).toBe(false);
      expect(Math.sin(p.rotY)).toBeGreaterThan(0);
      if (p.done) break;
    }
  });
});

describe('the valet drive', () => {
  /** Every half meter of a route. */
  const along = (route: ReturnType<typeof arrivalRoute>) => {
    const out = [];
    for (let d = 0; ; d += 0.5) {
      const at = alongRoute(route, d);
      out.push(at);
      if (at.done) return out;
    }
  };

  it('brings guests in off Main Street round to each spot at the doors, on the pavement and clear of everything', () => {
    for (const curb of VALET_CURBS) {
      const route = arrivalRoute(curb);
      const end = alongRoute(route, 1e9);
      expect(end).toMatchObject({ x: curb.x, z: curb.z, done: true });
      for (const p of along(route)) {
        expect(onRoad(p, longest), `at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(true);
        expect(hitsObstacle(p, longest), `at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(false);
      }
    }
  });

  it('sends them away round the drive and down Main Street, past anyone stopped at the doors', () => {
    for (const from of [...VALET_CURBS, { x: -6, z: 21, rotY: Math.PI / 2 }]) {
      const route = departureRoute(from);
      for (const p of along(route).slice(4)) {
        expect(onRoad(p, longest)).toBe(true);
        expect(hitsObstacle(p, longest)).toBe(false);
        // Not through the other spot at the doors.
        for (const curb of VALET_CURBS)
          if (curb.x > from.x + 1)
            expect(Math.hypot(p.x - curb.x, p.z - curb.z)).toBeGreaterThan(1.6);
      }
    }
  });

  it('stops guests on the drive itself, in front of the doors, and has them wait for cars where people can stand', () => {
    for (const curb of VALET_CURBS) {
      expect(curb.z).toBeGreaterThan(VALET_DRIVE.z - VALET_DRIVE.rz);
      expect(atValetPickup(curb)).toBe(false);
    }
    expect(isWalkable(CASINO_FLOOR, VALET_WAIT_SPOT.x, VALET_WAIT_SPOT.z, 0)).toBe(true);
  });

  it('sends guests sooner, but not all at once, with more valets on shift', () => {
    expect(valetGap('park', 1, 0)).toBeGreaterThan(valetGap('park', 4, 0));
    expect(valetGap('park', 4, 0)).toBeGreaterThan(4000);
    expect(valetGap('park', 1, 1)).toBeGreaterThan(valetGap('park', 1, 0));
  });
});

describe('valet tips', () => {
  it('are full within par, drop a coin a second after, lose some for each dent, never below 0', () => {
    expect(valetTip('park', 1000, 0)).toBe(VALET_MAX_TIP);
    expect(valetTip('park', VALET_PAR_MS.park, 0)).toBe(VALET_MAX_TIP);
    expect(valetTip('park', VALET_PAR_MS.park + 5000, 0)).toBe(VALET_MAX_TIP - 5);
    expect(valetTip('fetch', 1000, 1)).toBe(VALET_MAX_TIP - VALET_DENT);
    expect(valetTip('fetch', 999_999, 3)).toBe(0);
  });
});

describe('job uniforms', () => {
  const mine: Avatar = {
    species: 'fox',
    fur: '#ff9f3a',
    outfit: '#2fae64',
    top: 'hoodie',
    hat: 'beanie',
    hair: 'curls',
    eyewear: 'round',
  };

  it('dresses you in the job’s uniform but keeps you looking like you', () => {
    const worn = wornLook(mine, 'valet');
    expect(worn).toMatchObject(JOB_UNIFORMS.valet);
    expect(worn).toMatchObject({ species: 'fox', fur: '#ff9f3a', hair: 'curls', eyewear: 'round' });
    expect(mine.top).toBe('hoodie'); // your own look isn't changed
  });

  it('is just your own look off shift', () => {
    expect(wornLook(mine, null)).toBe(mine);
    expect(wornLook(mine, undefined)).toBe(mine);
  });

  it('every job’s uniform is a valid look', () => {
    for (const job of JOB_IDS)
      expect(avatarSchema.safeParse(wornLook(mine, job)).success).toBe(true);
  });
});
