/**
 * Cars: the models on sale, where cars may drive, and how they drive.
 *
 * The client drives its own car with `stepCar` every frame (so it feels
 * instant) and sends the pose; the server checks the pose is on the road and
 * no further than the car could have gone, like it does for walking.
 *
 * A car points along (sin rotY, cos rotY), like a critter does.
 */
import {
  AIRFIELD,
  AIRFIELD_WAY,
  BIRCH_STREET,
  HOUSES,
  LANE_ROAD,
  SIDE_STREETS,
  POST_OFFICE_DRIVE,
  POST_OFFICE_MOUTH,
  POST_OFFICE_YARD,
  MAPLE_LANE,
  MOD_SHOP_BAY,
  OAK_STREET,
  SIDE_STREET_AREAS,
  ROAD,
  STREET,
  STREET_LAMPS,
  SIGNAL_POSTS,
  CURB_THINGS,
  TOWN_BENCHES,
  MAIN_EAST,
  MAIN_WEST,
  BEACH,
  BEACH_PALMS,
  FREIGHT_AISLES,
  FREIGHT_GATES,
  LIFEGUARDS,
  SUNSHADES,
  VALET_LOT,
  type Circle,
  type Rect,
} from './layout';
import {
  BOOST,
  BANK_BOULDERS,
  BOARD_POSTS,
  SPEEDWAY,
  SPEEDWAY_GATE,
  SPEEDWAY_NORTH_GATE,
  SURFACE_PACE,
  TRACKS,
  TRACK_IDS,
  surfaceAt,
} from './speedway';
import { GRASS_PACE, onGrass } from './grass';

import type { AircraftId } from './aircraft';
import type { BoatId } from './boats';
import type { CarMods } from './carMods';

/** The cars the dealership sells. */
export const CAR_MODEL_IDS = ['bubble', 'sedan', 'pickup', 'roadster'] as const;
/** Every kind of car, including ones that come with a job (not for sale). */
export type SaleModelId = (typeof CAR_MODEL_IDS)[number];
export type CarModelId = SaleModelId | 'mailtruck' | 'movingtruck' | 'policecar';

export interface CarModel {
  id: CarModelId;
  name: string;
  /** Price at the dealership, in cash. */
  price: number;
  /** Top speed forward (units a second) and how fast it gets there. */
  maxSpeed: number;
  accel: number;
  /** Turning rate (radians a second) at speed. */
  turn: number;
  /** Bumper to bumper. */
  length: number;
  /** Roof height, for drawing. */
  height: number;
  /** Paint colors on offer. */
  colors: string[];
  blurb: string;
}

/**
 * How big cars are, against the size they're drawn up at (CAR_DESIGNS): small enough to turn
 * round in a street, and to get by one another in it.
 */
export const CAR_SCALE = 0.85;

/** Every car at the size it's drawn up at. Only what draws one needs these. */
export const CAR_DESIGNS: Record<CarModelId, CarModel> = {
  bubble: {
    id: 'bubble',
    name: 'Bubble',
    price: 800,
    maxSpeed: 15,
    accel: 9,
    turn: 2.6,
    length: 3.6,
    height: 1.9,
    colors: ['#ff9fc6', '#6fd3ff', '#ffe066', '#7be08a'],
    blurb: 'Tiny, zippy, parks anywhere',
  },
  sedan: {
    id: 'sedan',
    name: 'Cruiser',
    price: 1500,
    maxSpeed: 18,
    accel: 10,
    turn: 2.2,
    length: 4.4,
    height: 2.1,
    colors: ['#4b8bff', '#ffc83d', '#3cc6c0', '#e8414b'],
    blurb: 'Comfy seats, honest speed',
  },
  pickup: {
    id: 'pickup',
    name: 'Hauler',
    price: 2200,
    maxSpeed: 16,
    accel: 8,
    turn: 1.9,
    length: 4.9,
    height: 2.3,
    colors: ['#9a5530', '#2fae64', '#d8d4e6', '#2a1838'],
    blurb: 'A pickup with a big bed',
  },
  roadster: {
    id: 'roadster',
    name: 'Roadster',
    price: 4500,
    maxSpeed: 24,
    accel: 14,
    turn: 2.4,
    length: 4.2,
    height: 1.6,
    colors: ['#e8414b', '#ffb000', '#1d1d2b', '#b58cff'],
    blurb: 'Low, loud and very fast',
  },
  mailtruck: {
    id: 'mailtruck',
    name: 'Mail Truck',
    price: 0,
    maxSpeed: 15,
    accel: 8,
    turn: 2.1,
    length: 4.6,
    height: 2.7,
    colors: ['#f4f1fa'],
    blurb: 'Comes with the mail carrier job',
  },
  movingtruck: {
    id: 'movingtruck',
    name: 'Moving Truck',
    price: 0,
    maxSpeed: 13,
    accel: 6.5,
    turn: 1.9,
    length: 5.6,
    height: 3,
    colors: ['#ff9f3a'],
    blurb: 'Comes with the movers job',
  },
  // (How fast it's driven depends on how badly they want you: see police.ts.)
  policecar: {
    id: 'policecar',
    name: 'Police Car',
    price: 0,
    maxSpeed: 20,
    accel: 13,
    turn: 2.5,
    length: 4.4,
    height: 2.1,
    colors: ['#f4f1fa'],
    blurb: 'Not for you',
  },
};

/** Every car, at the size it is on the street. */
export const CAR_MODELS = Object.fromEntries(
  Object.entries(CAR_DESIGNS).map(([id, m]) => [
    id,
    { ...m, length: m.length * CAR_SCALE, height: m.height * CAR_SCALE },
  ]),
) as Record<CarModelId, CarModel>;

/** Half a car's width: how close its middle may come to a curb. */
export const CAR_HALF_WIDTH = 1.05 * CAR_SCALE;
/** Shift gives a little more top speed. */
export { BOOST };
/** Reverse is slower than forward. */
export const REVERSE = 0.4;
/** How close you must stand to a car to get in (or start breaking into it). */
export const CAR_REACH = 3.2;

/**
 * Where cars may drive: Main Street and the side streets, sidewalks and all, and the beach
 * (it's a cartoon town). Lamp posts and benches are solid, though. The grass beside the
 * streets as well: see grass.ts.
 */
export const DRIVE_AREAS: Rect[] = [
  { minX: MAIN_WEST, maxX: MAIN_EAST, minZ: STREET.minZ, maxZ: STREET.maxZ },
  ...SIDE_STREET_AREAS,
  VALET_LOT,
  MOD_SHOP_BAY,
  SPEEDWAY_GATE,
  SPEEDWAY_NORTH_GATE,
  SPEEDWAY,
  POST_OFFICE_YARD,
  POST_OFFICE_DRIVE,
  POST_OFFICE_MOUTH,
  AIRFIELD_WAY,
  AIRFIELD,
  BEACH,
  ...FREIGHT_AISLES,
  ...FREIGHT_GATES,
];

/** Things a car can't drive through: it crashes into them instead. */
export const CAR_OBSTACLES: Circle[] = [
  ...STREET_LAMPS,
  ...SIGNAL_POSTS.map(({ x, z, r }) => ({ x, z, r })),
  ...CURB_THINGS.map(({ x, z, r }) => ({ x, z, r })),
  ...TRACK_IDS.flatMap((t) => TRACKS[t].bales),
  ...BOARD_POSTS,
  ...BANK_BOULDERS,
  ...BEACH_PALMS,
  ...SUNSHADES,
  ...LIFEGUARDS,
  ...TOWN_BENCHES.flatMap((b) => b.obstacles).filter((o) =>
    DRIVE_AREAS.some((r) => o.x >= r.minX && o.x <= r.maxX && o.z >= r.minZ && o.z <= r.maxZ),
  ),
];

/** Hitting something at least this fast is a crash (a bang and a puff of smoke). */
export const CRASH_SPEED = 4;

export interface CarPose {
  x: number;
  z: number;
  rotY: number;
  /** Forward speed (negative in reverse). */
  speed: number;
}

/** One step of driving: the new pose, and how hard it hit something (if it crashed). */
export interface CarStep extends CarPose {
  crash?: number;
}

export interface DriveInput {
  /** -1 (brake / reverse) to 1 (gas). */
  throttle: number;
  /** -1 (right) to 1 (left). */
  steer: number;
  boost: boolean;
  /** Back wheels locked: slower, but round it comes. */
  handbrake?: boolean;
}
/** What the handbrake takes off your speed (m/s²), and how much tighter you turn on it. */
const HANDBRAKE = 7;
const HANDBRAKE_TURN = 1.6;

/** Two circles that cover a car's body: one over the front wheels, one over the back. */
export function carHull(pose: { x: number; z: number; rotY: number }, length: number): Circle[] {
  const fx = Math.sin(pose.rotY);
  const fz = Math.cos(pose.rotY);
  const off = length / 2 - CAR_HALF_WIDTH;
  return [-1, 1].map((s) => ({
    x: pose.x + fx * off * s,
    z: pose.z + fz * off * s,
    r: CAR_HALF_WIDTH,
  }));
}

const inside = (r: Rect, x: number, z: number, inset: number) =>
  x >= r.minX + inset && x <= r.maxX - inset && z >= r.minZ + inset && z <= r.maxZ - inset;

const paved = (x: number, z: number) => DRIVE_AREAS.some((r) => inside(r, x, z, 0));

/** On the road, or the grass beside it: every part of the car is over somewhere cars may drive. */
export function onRoad(pose: { x: number; z: number; rotY: number }, length: number): boolean {
  return carHull(pose, length).every((c) => {
    const r = c.r * 0.9;
    // (A hull circle may straddle two areas, at the corner of Maple Lane.)
    return DRIVE_AREAS.some((a) => inside(a, c.x, c.z, r)) || onGrass(c.x, c.z, r);
  });
}

const overlaps = (a: Circle[], b: Circle[]) =>
  a.some((p) => b.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < p.r + q.r));

/** The car's body is into a lamp post (or anything else solid). `slack` forgives a little. */
export function hitsObstacle(
  pose: { x: number; z: number; rotY: number },
  length: number,
  slack = 0,
): boolean {
  return carHull(pose, length).some((c) =>
    CAR_OBSTACLES.some((o) => Math.hypot(c.x - o.x, c.z - o.z) < c.r + o.r - slack),
  );
}

/**
 * One step of driving. Gas speeds up, the brake (throttle against the way
 * you're going) stops quickly then reverses, and the car coasts to a stop
 * with no input. Steering turns more as the car goes faster (none standing
 * still), and turns the other way in reverse, like a real car.
 *
 * Hitting a lamp post or another car at speed is a crash: it stops dead,
 * and the step says how hard it hit. Slower, or at the edge of the town, it
 * can still slide along on one axis, so brushing something doesn't trap you.
 */
export function stepCar(
  pose: CarPose,
  input: DriveInput,
  model: CarModel,
  dt: number,
  others: Circle[][] = [],
): CarStep {
  // Grass holds a car back (and at the speedway, a little, dirt).
  const pace = paved(pose.x, pose.z) ? SURFACE_PACE[surfaceAt(pose.x, pose.z)] : GRASS_PACE;
  const top = model.maxSpeed * (input.boost ? BOOST : 1) * pace;
  let speed = pose.speed;
  const throttle = Math.max(-1, Math.min(1, input.throttle));
  if (input.handbrake) speed -= Math.sign(speed) * Math.min(Math.abs(speed), HANDBRAKE * dt);
  else if (throttle !== 0 && Math.sign(throttle) !== Math.sign(speed) && Math.abs(speed) > 0.1) {
    speed += throttle * model.accel * 2.2 * dt; // braking is stronger than the engine
  } else if (throttle !== 0) {
    speed += throttle * model.accel * dt;
  } else {
    speed -= Math.sign(speed) * Math.min(Math.abs(speed), 5 * dt);
  }
  // Past top speed (boost let go): ease back down instead of snapping.
  if (speed > top) speed = Math.max(top, speed - model.accel * 1.5 * dt);
  speed = Math.max(-model.maxSpeed * REVERSE, speed);

  const grip = Math.max(-1, Math.min(1, speed / 6));
  const turn = model.turn * (input.handbrake ? HANDBRAKE_TURN : 1);
  const rotY = pose.rotY + Math.max(-1, Math.min(1, input.steer)) * turn * grip * dt;
  const dx = Math.sin(rotY) * speed * dt;
  const dz = Math.cos(rotY) * speed * dt;
  const solid = (p: { x: number; z: number; rotY: number }) =>
    hitsObstacle(p, model.length) || others.some((o) => overlaps(carHull(p, model.length), o));
  const ok = (p: { x: number; z: number; rotY: number }) => onRoad(p, model.length) && !solid(p);
  const ahead = { x: pose.x + dx, z: pose.z + dz, rotY };
  if (!ok(ahead) && solid(ahead) && Math.abs(speed) >= CRASH_SPEED)
    return { ...pose, speed: 0, crash: Math.abs(speed) };
  const tries = [
    { x: pose.x + dx, z: pose.z + dz, rotY },
    { x: pose.x + dx, z: pose.z, rotY },
    { x: pose.x, z: pose.z + dz, rotY },
  ];
  for (const [i, next] of tries.entries()) {
    // Sliding along a curb scrubs off speed.
    if (ok(next)) return { ...next, speed: i === 0 ? speed : speed * 0.9 };
  }
  // Can't turn here either: stay put, stopped.
  return ok({ ...pose, rotY }) ? { ...pose, rotY, speed: 0 } : { ...pose, speed: 0 };
}

/** Where a driver steps out: beside the driver's door if there's ground, else the other side. */
export function exitSpots(pose: {
  x: number;
  z: number;
  rotY: number;
}): { x: number; z: number }[] {
  const fx = Math.sin(pose.rotY);
  const fz = Math.cos(pose.rotY);
  // Left of the car (the driver's side) is (fz, -fx) when it points along (fx, fz).
  const spots: { x: number; z: number }[] = [];
  for (const side of [1, -1])
    for (const d of [CAR_HALF_WIDTH + 0.9, CAR_HALF_WIDTH + 2])
      spots.push({ x: pose.x + fz * side * d, z: pose.z - fx * side * d });
  return spots;
}

// ------------------------------------------------------------------ stealing

/** The two mini-games for stealing a car, in order. */
export const THEFT_STAGES = ['pick', 'wire'] as const;
export type TheftStage = (typeof THEFT_STAGES)[number];
/** Nobody really finishes a stage faster than this (ms): quicker "wins" are refused. */
export const THEFT_MIN_MS: Record<TheftStage, number> = { pick: 2500, wire: 2000 };
/** A stage not finished by then has failed (ms). */
export const THEFT_MAX_MS: Record<TheftStage, number> = { pick: 30_000, wire: 25_000 };
/**
 * A stolen car left alone this long goes back to its spot and locks (ms), once the one who
 * stole it has left the lobby.
 */
export const STOLEN_CAR_RETURN_MS = 120_000;
/**
 * While they're still around, it stays where they parked it (outside the casino, a shop)
 * for this long, so it's still there when they come back out; then it goes home anyway.
 */
export const STOLEN_CAR_KEEP_MS = 30 * 60_000;
/** How long a set-off alarm blares, and how long before you can try that car again (ms). */
export const ALARM_COOLDOWN_MS = 12_000;

/**
 * Cars parked along the street that anyone can try to steal. Traffic keeps right, so a car
 * at the curb faces the way that side's lane drives: west on the casino side of Main
 * Street, east across it (and the same on the side streets).
 */
export const STREET_CARS: Array<{
  id: string;
  model: CarModelId;
  color: string;
  x: number;
  z: number;
  rotY: number;
}> = [
  {
    id: 'street-1',
    model: 'sedan',
    color: '#4b8bff',
    // Across the road (the near curb west of the casino is the valet's way to the lot), west of
    // the valet pick-up.
    x: -40,
    z: ROAD.maxZ - 1.3,
    rotY: Math.PI / 2,
  },
  {
    id: 'street-2',
    model: 'bubble',
    color: '#ffc83d',
    // Across the road: the near curb here is the valet drive's way out.
    x: 12,
    z: ROAD.maxZ - 1.3,
    rotY: Math.PI / 2,
  },
  {
    id: 'street-3',
    model: 'sedan',
    color: '#3cc6c0',
    x: 24,
    z: ROAD.minZ + 1.3,
    rotY: -Math.PI / 2,
  },
  {
    id: 'street-4',
    model: 'pickup',
    color: '#9a5530',
    x: -78,
    z: ROAD.maxZ - 1.3,
    rotY: Math.PI / 2,
  },
  {
    id: 'street-5',
    model: 'roadster',
    color: '#e8414b',
    x: 44,
    z: ROAD.maxZ - 1.3,
    rotY: Math.PI / 2,
  },
  {
    id: 'street-6',
    model: 'bubble',
    color: '#7be08a',
    x: MAPLE_LANE.x + (LANE_ROAD / 2 - 1.4),
    z: 64,
    rotY: Math.PI,
  },
  // Up on Oak Street and Birch Lane.
  {
    id: 'street-7',
    model: 'pickup',
    color: '#ff8a3d',
    x: -12,
    z: OAK_STREET.at - (LANE_ROAD / 2 - 1.4),
    rotY: -Math.PI / 2,
  },
  {
    id: 'street-8',
    model: 'sedan',
    color: '#7b4bd1',
    x: BIRCH_STREET.at - (LANE_ROAD / 2 - 1.4),
    z: 150,
    rotY: 0,
  },
];

/** Colors for the townsfolk's own cars. */
const HOME_CAR_COLORS = [
  '#4b8bff',
  '#ffc83d',
  '#3cc6c0',
  '#e8414b',
  '#7be08a',
  '#b07be0',
  '#ff8a3d',
  '#f3f0ff',
];
const HOME_CAR_MODELS: CarModelId[] = ['sedan', 'bubble', 'pickup', 'sedan', 'roadster'];

/**
 * The townsfolk's cars parked at the curb out front of their houses (see House.parked), up
 * and down every street. Not near a corner, where they'd be in the way of turning cars.
 */
export const HOME_CARS: typeof STREET_CARS = HOUSES.flatMap((house, i) => {
  if (house.parked !== 'curb') return [];
  const street = SIDE_STREETS.find((s) => s.id === house.street)!;
  const side =
    street.along === 'z' ? Math.sign(house.x - street.at) : Math.sign(house.z - street.at);
  const along = street.along === 'z' ? house.z : house.x;
  // Just past the house's middle, on the far side from its garage's driveway.
  const at = along - house.garage.side * 1.5;
  const across = side * (LANE_ROAD / 2 - 1.4);
  const point =
    street.along === 'z' ? { x: street.at + across, z: at } : { x: at, z: street.at + across };
  // Keep clear of corners (other streets and Main Street) and other parked cars.
  const nearCorner = [...SIDE_STREET_AREAS, { minX: -1e9, maxX: 1e9, ...ROAD }].some(
    (r, k) =>
      k !== SIDE_STREETS.indexOf(street) &&
      point.x > r.minX - 6 &&
      point.x < r.maxX + 6 &&
      point.z > r.minZ - 6 &&
      point.z < r.maxZ + 6,
  );
  if (nearCorner) return [];
  if (STREET_CARS.some((c) => Math.hypot(c.x - point.x, c.z - point.z) < 8)) return [];
  const rotY =
    street.along === 'x' ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : side > 0 ? Math.PI : 0;
  return [
    {
      id: `home-${house.id.replace('house-', '')}`,
      model: HOME_CAR_MODELS[i % HOME_CAR_MODELS.length]!,
      color: HOME_CAR_COLORS[(i * 3) % HOME_CAR_COLORS.length]!,
      ...point,
      rotY,
    },
  ];
});

/**
 * Where your own car is parked when you arrive: along the near curb, outside the dealership
 * (and not across the mod shop's way in), then on up the street. The first one free, so no two
 * are ever in the same place; there's one for everybody a lobby holds.
 */
export const PARKING_SPOTS: Array<{ x: number; z: number; rotY: number }> = [
  50, 56, 68, 74, 80, 44, 38, 62, 98, 104, 110, 116, 122, 128, 134, 140, 146, 152, 158, 164, 170,
  176, 182, 188,
].map((x) => ({ x, z: ROAD.minZ + 1.3, rotY: -Math.PI / 2 }));

// ------------------------------------------------------------------ owning cars

/** A car you bought: it's saved to your account, with what the mod shop's done to it. */
export interface OwnedCar extends CarMods {
  id: string;
  model: CarModelId;
  color: string;
  /** Stolen, then given new plates: worth no more to sell than they cost. */
  stolen?: true;
}

/** Your cars, and which one is parked outside when you arrive. */
export interface Garage {
  cars: OwnedCar[];
  active: string | null;
  /** The kinds of aircraft you own, for the airfield: yours to fly for nothing. */
  aircraft?: AircraftId[];
  /** The kinds of boat you own, for the pier: yours to take out for nothing. */
  boats?: BoatId[];
}

export const emptyGarage = (): Garage => ({ cars: [], active: null });
/** The most cars one account can own. */
export const MAX_GARAGE = 6;
/** Keeping a car you stole: new plates for it at the mod shop, by what it's worth. */
export const platesPrice = (model: CarModelId): number => Math.round(CAR_MODELS[model].price / 4);
/** What selling a car gives you: half its price, or for a stolen one just what its plates cost. */
export const carResale = (car: Pick<OwnedCar, 'model' | 'stolen'>): number =>
  car.stolen ? platesPrice(car.model) : Math.floor(CAR_MODELS[car.model].price / 2);
