/**
 * Aircraft: the ones at Chip Field, how they fly, what they can fly into, and coming down
 * under a parachute.
 *
 * As with cars, the pilot's own client flies (stepFlight) and sends where it is; the server
 * checks it's no further than it could have gone, and not inside a building. Out of doors only,
 * and up to a ceiling. `y` is the height of the wheels.
 *
 * It's a cartoon: hands off, a plane flies straight and level and a helicopter hovers.
 */
import {
  AIRFIELD,
  AIRFIELD_WAY,
  CASINO_FLOOR,
  CONTROL_TOWER,
  DEALERSHIP,
  HANGAR,
  HOUSES,
  HOUSE_DEPTH,
  HOUSE_WIDTH,
  LAKE,
  LIGHTHOUSE,
  MOD_SHOP,
  PARK,
  POST_OFFICE,
  SHOP_DEPTH,
  SIDE_STREET_AREAS,
  STOREFRONTS,
  STOREFRONT_WIDTH,
  STOREFRONT_Z,
  STREET,
  TOWERS,
  TOWN_EDGE,
  storefrontAt,
  type Circle,
  type Rect,
} from './layout';
import { DOWNS_BARN } from './downs';
import { isWalkable } from './movement';
import { SPEEDWAY, terrainHeight } from './speedway';

export const AIRCRAFT_IDS = ['hopper', 'stunt', 'heli'] as const;
export type AircraftId = (typeof AIRCRAFT_IDS)[number];

export interface AircraftModel {
  id: AircraftId;
  name: string;
  kind: 'plane' | 'heli';
  /** What it costs to buy, and to take up once if it isn't yours. */
  price: number;
  rent: number;
  maxSpeed: number;
  accel: number;
  /** Turning rate (radians a second) and how fast it climbs and dives. */
  turn: number;
  climb: number;
  /** A plane leaves the ground at this speed, and sinks if it gets much slower. */
  takeoff: number;
  length: number;
  color: string;
  blurb: string;
}

export const AIRCRAFT: Record<AircraftId, AircraftModel> = {
  hopper: {
    id: 'hopper',
    name: 'Cloud Hopper',
    kind: 'plane',
    price: 6000,
    rent: 40,
    maxSpeed: 32,
    accel: 7,
    turn: 0.85,
    climb: 9,
    takeoff: 13,
    length: 6.4,
    color: '#ffc83d',
    blurb: 'Gentle, steady, very hard to upset',
  },
  stunt: {
    id: 'stunt',
    name: 'Red Rascal',
    kind: 'plane',
    price: 14000,
    rent: 80,
    maxSpeed: 48,
    accel: 12,
    turn: 1.3,
    climb: 16,
    takeoff: 16,
    length: 5.6,
    color: '#e8414b',
    blurb: 'A stunt plane: quick, twitchy, loud',
  },
  heli: {
    id: 'heli',
    name: 'Chip Chopper',
    kind: 'heli',
    price: 18000,
    rent: 100,
    maxSpeed: 28,
    accel: 11,
    turn: 1.6,
    climb: 9,
    takeoff: 0,
    length: 6,
    color: '#3cc6c0',
    blurb: 'Hovers, and lands anywhere. Even roofs',
  },
};

/** Shift, for a bit more speed. */
export const AIR_BOOST = 1.25;
/** As high as they go (m). */
export const CEILING = 140;
/** As far out as they go. */
export const SKY: Rect = { minX: -340, maxX: 370, minZ: -190, maxZ: 560 };
/** How near to an aircraft you can climb in. */
export const AIRCRAFT_REACH = 4.5;
/** Left empty this long, away from its stand, an aircraft's flown back there (ms). */
export const AIRCRAFT_RETURN_MS = 90_000;

/** Where each aircraft stands on the apron, nose to the runway. */
export const AIRCRAFT_STANDS: Array<{ id: string; model: AircraftId; x: number; z: number }> = (
  [
    [-138, 'hopper'],
    [-118, 'stunt'],
    [-98, 'heli'],
    [-22, 'heli'],
    [-2, 'stunt'],
    [18, 'hopper'],
  ] as const
).map(([x, model], i) => ({ id: `air-${i + 1}`, model, x, z: 374 }));

export interface FlightPose {
  x: number;
  y: number;
  z: number;
  rotY: number;
  /** Nose up, and banked (negative: to the left), in radians: for show. */
  pitch: number;
  roll: number;
  /** Forward (a helicopter goes backward too), and upward. */
  speed: number;
  climb: number;
}

export interface FlightInput {
  /** Faster (1) or slower (-1). */
  throttle: number;
  /** -1 (right) to 1 (left). */
  steer: number;
  /** Up (1) or down (-1). */
  lift: number;
  boost: boolean;
}

export interface FlightStep extends FlightPose {
  grounded: boolean;
  /** It flew into something. */
  crash?: true;
}

// ------------------------------------------------------------------ what's in the way

/** Something solid with a flat enough top. */
export interface Block extends Rect {
  top: number;
}

const round = (c: { x: number; z: number; r: number }, top: number): Block => ({
  minX: c.x - c.r,
  maxX: c.x + c.r,
  minZ: c.z - c.r,
  maxZ: c.z + c.r,
  top,
});

/** The casino's roof, over both its floors, and its wings'. */
export const CASINO_TOP = 15.8;
export const WING_TOP = 9.8;

/** Every building in town, by how tall it is. */
export const SKYLINE: Block[] = [
  { ...CASINO_FLOOR.bounds, top: CASINO_TOP },
  ...(CASINO_FLOOR.wings ?? []).map((w) => ({ ...w.bounds, top: WING_TOP })),
  ...STOREFRONTS.map((_, i) => {
    const { x } = storefrontAt(i);
    return {
      minX: x - STOREFRONT_WIDTH / 2,
      maxX: x + STOREFRONT_WIDTH / 2,
      minZ: STOREFRONT_Z,
      maxZ: STOREFRONT_Z + SHOP_DEPTH,
      top: 9.4,
    };
  }),
  {
    minX: DEALERSHIP.x - DEALERSHIP.width / 2,
    maxX: DEALERSHIP.x + DEALERSHIP.width / 2,
    minZ: DEALERSHIP.minZ,
    maxZ: DEALERSHIP.maxZ,
    top: 6.8,
  },
  { ...MOD_SHOP, top: 6.5 },
  { ...POST_OFFICE, top: 7.7 },
  // The racecourse: its barn, and the grandstand's roof.
  {
    minX: DOWNS_BARN.minX,
    maxX: DOWNS_BARN.maxX,
    minZ: DOWNS_BARN.minZ,
    maxZ: DOWNS_BARN.maxZ,
    top: 6,
  },
  { minX: -23, maxX: 13, minZ: -31, maxZ: -23, top: 7.6 },
  ...HOUSES.map((h) => {
    const alongZ = Math.abs(Math.sin(h.rotY)) > 0.5;
    const [w, d] = alongZ ? [HOUSE_DEPTH, HOUSE_WIDTH] : [HOUSE_WIDTH, HOUSE_DEPTH];
    return {
      minX: h.x - w / 2,
      maxX: h.x + w / 2,
      minZ: h.z - d / 2,
      maxZ: h.z + d / 2,
      top: 7,
    };
  }),
  ...TOWERS.map(({ height, minX, maxX, minZ, maxZ }) => ({ minX, maxX, minZ, maxZ, top: height })),
  { ...HANGAR, top: 9 },
  round(CONTROL_TOWER, CONTROL_TOWER.height),
  round(LIGHTHOUSE, LIGHTHOUSE.height),
];

/** The blocks by the squares of town they're in: there are a couple of hundred. */
const SQUARE = 32;
let squares: Map<string, Block[]> | null = null;
function blocksNear(x: number, z: number): readonly Block[] {
  if (!squares) {
    squares = new Map();
    for (const b of SKYLINE)
      for (let i = Math.floor((b.minX - 3) / SQUARE); i <= Math.floor((b.maxX + 3) / SQUARE); i++)
        for (
          let j = Math.floor((b.minZ - 3) / SQUARE);
          j <= Math.floor((b.maxZ + 3) / SQUARE);
          j++
        ) {
          const key = `${i},${j}`;
          squares.set(key, [...(squares.get(key) ?? []), b]);
        }
  }
  return squares.get(`${Math.floor(x / SQUARE)},${Math.floor(z / SQUARE)}`) ?? [];
}

const over = (b: Rect, x: number, z: number, by: number) =>
  x > b.minX - by && x < b.maxX + by && z > b.minZ - by && z < b.maxZ + by;

/** A step up this small is taken as landing on it rather than hitting its side. */
const LIP = 0.7;

/** The height of whatever's under an aircraft at this height: the ground, or a roof. */
export function floorUnder(x: number, z: number, y: number): number {
  let floor = terrainHeight(x, z);
  for (const b of blocksNear(x, z))
    if (b.top <= y + LIP && over(b, x, z, 0)) floor = Math.max(floor, b.top);
  return floor;
}

/** Whether something this wide, at this height, is into the side of a building. */
export const hitsBlock = (x: number, z: number, y: number, r = 1.5): boolean =>
  blocksNear(x, z).some((b) => y < b.top - LIP && over(b, x, z, r));

/** Out over the lake (the lighthouse's island is dry). */
export const overWater = (x: number, z: number): boolean =>
  Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r - 1 &&
  Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) > 9;

// ------------------------------------------------------------------ flying

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
/** Move `from` toward `to` by at most `by`. */
const toward = (from: number, to: number, by: number) => from + clamp(to - from, -by, by);
const ease = (from: number, to: number, rate: number, dt: number) =>
  from + (to - from) * (1 - Math.exp(-rate * dt));

/** Low down, a descent is held to this, so it settles onto its wheels. */
const flare = (above: number) => -(1.2 + above * 0.55);
/** The fastest a plane can come in and still land on its wheels, not its nose. */
export const landingSpeed = (m: AircraftModel): number => m.takeoff * 1.6;

/** One moment of flying. `solid`: other things on the ground (cars, aircraft, lamp posts). */
export function stepFlight(
  pose: FlightPose,
  input: FlightInput,
  model: AircraftModel,
  dt: number,
  solid: readonly Circle[] = [],
): FlightStep {
  const heli = model.kind === 'heli';
  const throttle = clamp(input.throttle, -1, 1);
  const steer = clamp(input.steer, -1, 1);
  const lift = clamp(input.lift, -1, 1);
  const top = model.maxSpeed * (input.boost ? AIR_BOOST : 1);
  const under = floorUnder(pose.x, pose.z, pose.y);
  const above = pose.y - under;
  const onGround = above < 0.05 && pose.climb > -1;
  let { speed, climb, rotY } = pose;

  if (heli) {
    const want = onGround && lift <= 0 ? 0 : throttle * (throttle < 0 ? top * 0.4 : top);
    speed = toward(speed, want, model.accel * (onGround ? 2.5 : 1) * dt);
    climb = ease(climb, lift * model.climb, 3, dt);
    if (!onGround) rotY += steer * model.turn * dt;
  } else if (onGround) {
    if (throttle > 0) speed = toward(speed, top, model.accel * dt);
    else speed = toward(speed, throttle < 0 ? -3 : 0, (throttle < 0 ? 16 : 4) * dt);
    rotY += steer * 1.3 * clamp(speed / 5, -1, 1) * dt;
    climb = lift > 0 && speed >= model.takeoff ? Math.max(climb, 2) : 0;
  } else {
    // Hands off, it cruises. Too slow, and the wings let go: down it comes till it's faster.
    const slowest = model.takeoff * 0.75;
    const cruise = model.maxSpeed * 0.65;
    const want = throttle > 0 ? top : throttle < 0 ? slowest : Math.min(speed, cruise);
    speed = toward(speed, Math.max(want, throttle ? 0 : cruise), model.accel * dt);
    const grip = clamp((speed - slowest) / (model.takeoff * 0.4), 0, 1);
    climb = ease(climb, lift * model.climb * grip - (1 - grip) * 2.5, 2.5, dt);
    rotY += steer * model.turn * dt;
  }
  // Coming down gently enough (or straight down), it rounds out over the ground by itself.
  const gentle = heli || speed <= landingSpeed(model);
  if (!onGround && gentle) climb = Math.max(climb, flare(above));
  if (pose.y >= CEILING - 1) climb = Math.min(climb, 0);

  // Out at the edge of the sky, it comes about for home.
  const edge = 45;
  if (!onGround && !over(SKY, pose.x, pose.z, -edge)) {
    const home = Math.atan2(-60 - pose.x, 180 - pose.z);
    const off = Math.atan2(Math.sin(home - rotY), Math.cos(home - rotY));
    rotY += clamp(off, -1, 1) * 2 * dt;
  }

  const next: FlightPose = {
    x: clamp(pose.x + Math.sin(rotY) * speed * dt, SKY.minX, SKY.maxX),
    y: Math.min(CEILING, pose.y + climb * dt),
    z: clamp(pose.z + Math.cos(rotY) * speed * dt, SKY.minZ, SKY.maxZ),
    rotY,
    pitch: ease(
      pose.pitch,
      heli
        ? onGround
          ? 0
          : (-speed / model.maxSpeed) * 0.3
        : Math.atan2(climb, Math.max(speed, 12)),
      5,
      dt,
    ),
    roll: ease(pose.roll, onGround ? 0 : -steer * (heli ? 0.22 : 0.65), 4, dt),
    speed,
    climb,
  };

  // Into the side of something: at a crawl it just stops, otherwise that's that.
  const low = next.y - terrainHeight(next.x, next.z) < 3;
  const into =
    hitsBlock(next.x, next.z, next.y) ||
    (low &&
      solid.some((c) => {
        // (Only going in: anything too close already doesn't hold it there.)
        const d = Math.hypot(next.x - c.x, next.z - c.z);
        return d < c.r + 1.1 && d < Math.hypot(pose.x - c.x, pose.z - c.z);
      }));
  if (into) {
    const stopped = { ...pose, speed: 0, climb: 0 };
    return Math.abs(speed) > 7
      ? { ...pose, grounded: onGround, crash: true }
      : { ...stopped, grounded: onGround };
  }
  const floor = floorUnder(next.x, next.z, Math.max(next.y, pose.y));
  if (next.y > floor) {
    // Taxiing off a kerb or over a bump: wheels stay down.
    const rolling = onGround && climb <= 0 && next.y - floor < LIP;
    return rolling ? { ...next, y: floor, climb: 0, grounded: true } : { ...next, grounded: false };
  }
  if (overWater(next.x, next.z)) return { ...next, y: floor, grounded: true, crash: true };
  // Down: on its wheels if it came in gently.
  if (!onGround && climb < -5.5 && !gentle)
    return { ...next, y: floor, grounded: true, crash: true };
  return { ...next, y: floor, climb: Math.max(0, climb), grounded: true };
}

// ------------------------------------------------------------------ parachutes

/** Down gently, and drifting where you steer. */
export const CHUTE_SINK = 4.2;
export const CHUTE_DRIFT = 7;
/** Bailing out (or being thrown clear of a crash) leaves you at least this high up. */
export const CHUTE_OPENS = 16;

export interface ChutePose {
  x: number;
  y: number;
  z: number;
}

/** One moment under a parachute, drifting along (dx, dz), each -1 to 1. Null once you're down. */
export function stepChute(at: ChutePose, dx: number, dz: number, dt: number): ChutePose | null {
  const long = Math.max(1, Math.hypot(dx, dz));
  const x = clamp(at.x + (dx / long) * CHUTE_DRIFT * dt, SKY.minX, SKY.maxX);
  const z = clamp(at.z + (dz / long) * CHUTE_DRIFT * dt, SKY.minZ, SKY.maxZ);
  const y = at.y - CHUTE_SINK * dt;
  // Brushing down a wall rather than going through it.
  const next = hitsBlock(x, z, y, 0.4) ? { x: at.x, y, z: at.z } : { x, y, z };
  return y <= floorUnder(next.x, next.z, at.y) ? null : next;
}

/** Open ground you might come down on: never indoors, or on somebody's game. */
const LANDING_GROUND: Rect[] = [
  { ...STREET, minX: -TOWN_EDGE, maxX: TOWN_EDGE },
  ...SIDE_STREET_AREAS,
  AIRFIELD,
  AIRFIELD_WAY,
  PARK,
  SPEEDWAY,
];

/** The nearest spot to stand on, out of doors: where a pilot gets out, or a parachute lands. */
export function landingSpot(
  x: number,
  z: number,
  clear: (p: { x: number; z: number }) => boolean = () => true,
): { x: number; z: number; far: number } {
  let best: { x: number; z: number; far: number } | null = null;
  for (const r of LANDING_GROUND) {
    const at = {
      x: clamp(x, r.minX + 1, r.maxX - 1),
      z: clamp(z, r.minZ + 1, r.maxZ - 1),
    };
    if (best && Math.hypot(at.x - x, at.z - z) >= best.far) continue;
    // Round about, till there's room.
    search: for (let ring = 0; ring < 9; ring++)
      for (let k = 0; k < (ring ? 10 : 1); k++) {
        const p = {
          x: at.x + Math.sin((k / 10) * Math.PI * 2) * ring * 1.2,
          z: at.z + Math.cos((k / 10) * Math.PI * 2) * ring * 1.2,
        };
        if (!over(r, p.x, p.z, 0) || !isWalkable(CASINO_FLOOR, p.x, p.z) || !clear(p)) continue;
        const far = Math.hypot(p.x - x, p.z - z);
        if (!best || far < best.far) best = { ...p, far };
        break search;
      }
  }
  return best ?? { x: AIRFIELD_WAY.minX + 4, z: AIRFIELD_WAY.maxZ, far: Infinity };
}
