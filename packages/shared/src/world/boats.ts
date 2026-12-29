/**
 * Boats: the ones moored at the pier, how they handle, where they can go, and getting out.
 *
 * As with cars, the skipper's own client drives (stepBoat) and sends where it is; the server
 * checks it's no further than it could have gone, and still in the water. A boat keeps some of
 * the way it was going when it turns, so it slides round.
 */
import { BEACH, PIER, PIER_HEAD, SHORE_X, type Circle, type Rect } from './layout';
import { inSea } from './sea';

export const BOAT_IDS = ['skiff', 'jetski', 'speedboat'] as const;
export type BoatId = (typeof BOAT_IDS)[number];

export interface BoatModel {
  id: BoatId;
  name: string;
  icon: string;
  /** What it costs to buy, and to take out once if it isn't yours. */
  price: number;
  rent: number;
  maxSpeed: number;
  accel: number;
  /** Turning rate (radians a second) at speed. */
  turn: number;
  /** How fast it stops sliding sideways: less slides more. */
  grip: number;
  length: number;
  width: number;
  color: string;
  blurb: string;
}

export const BOATS: Record<BoatId, BoatModel> = {
  skiff: {
    id: 'skiff',
    name: 'Puddle Duck',
    icon: '🛶',
    price: 1200,
    rent: 15,
    maxSpeed: 12,
    accel: 5,
    turn: 1.3,
    grip: 2.4,
    length: 4.2,
    width: 1.8,
    color: '#ffc83d',
    blurb: 'A little motor, and all day to get there',
  },
  jetski: {
    id: 'jetski',
    name: 'Wave Weasel',
    icon: '🌊',
    price: 3500,
    rent: 30,
    maxSpeed: 23,
    accel: 13,
    turn: 2.3,
    grip: 1.7,
    length: 3,
    width: 1.2,
    color: '#3cc6c0',
    blurb: 'Turns on a clam, and slides on anything',
  },
  speedboat: {
    id: 'speedboat',
    name: 'Salty Fox',
    icon: '🚤',
    price: 7500,
    rent: 50,
    maxSpeed: 28,
    accel: 10,
    turn: 1.5,
    grip: 1.5,
    length: 6,
    width: 2.4,
    color: '#e8414b',
    blurb: 'The fastest thing on the water',
  },
};

/** Shift, for a bit more speed. */
export const BOAT_BOOST = 1.2;
/** How near its side you can climb in, from the pier or the water (m). */
export const BOARD_REACH = 2.6;
/** Left empty this long, away from its mooring, a boat's towed back there (ms). */
export const BOAT_RETURN_MS = 180_000;
/** Hitting something at least this fast is a crash. */
export const BOAT_CRASH_SPEED = 6;
/** Where boats can go: out past the swimmers' buoys, and along the coast both ways. */
export const BAY: Rect = { minX: -520, maxX: SHORE_X - 4, minZ: -70, maxZ: 460 };
/** The pier's sides keep a hull off by this much (m). */
const FENDER = 0.3;
/** Boats' ids start with this, so the police can tell who's afloat from who's in the air. */
const PREFIX = 'boat-';
export const isBoatId = (id: string | null): boolean => id?.startsWith(PREFIX) ?? false;

/** Where each is tied up: stern to the pier, nose out. `edge` is the pier's side there. */
export const MOORINGS = (
  [
    [-362, 1, 'skiff'],
    [-378, 1, 'jetski'],
    [-386, 1, 'speedboat'],
    [-362, -1, 'jetski'],
    [-378, -1, 'skiff'],
    [-386, -1, 'speedboat'],
  ] as const
).map(([x, out, model], i) => {
  const edge = out > 0 ? PIER.maxZ : PIER.minZ;
  return {
    id: `${PREFIX}${i + 1}`,
    model: model as BoatId,
    x,
    edge,
    z: edge + out * (BOATS[model].length / 2 + 0.6),
    rotY: out > 0 ? 0 : Math.PI,
  };
});

export interface BoatPlace {
  x: number;
  z: number;
  rotY: number;
}
export interface BoatPose extends BoatPlace {
  /** The way it's moving over the water (m/s), which isn't always the way it points. */
  vx: number;
  vz: number;
}
export interface BoatInput {
  /** Forward (1) or back (-1). */
  throttle: number;
  /** -1 (right) to 1 (left). */
  steer: number;
  boost: boolean;
}
export interface BoatStep extends BoatPose {
  /** How hard it hit something, if it did. */
  crash?: number;
}

/** How fast it's going forward (negative: backward). */
export const boatSpeed = (p: BoatPose): number => p.vx * Math.sin(p.rotY) + p.vz * Math.cos(p.rotY);

/** Circles down the length of a boat that cover it. */
export function boatHull(at: BoatPlace, model: BoatModel): Circle[] {
  const r = model.width / 2;
  const off = model.length / 2 - r;
  return [-1, 0, 1].map((k) => ({
    x: at.x + Math.sin(at.rotY) * off * k,
    z: at.z + Math.cos(at.rotY) * off * k,
    r,
  }));
}

const touches = (c: Circle, b: Rect, slack: number): boolean => {
  const dx = c.x - Math.max(b.minX, Math.min(b.maxX, c.x));
  const dz = c.z - Math.max(b.minZ, Math.min(b.maxZ, c.z));
  return Math.hypot(dx, dz) < c.r + FENDER - slack;
};

/** All of it in the water, and clear of the pier. `slack` forgives a little. */
export const boatFits = (at: BoatPlace, model: BoatModel, slack = 0): boolean =>
  boatHull(at, model).every(
    (c) =>
      c.x >= BAY.minX - slack &&
      c.x <= BAY.maxX + slack &&
      c.z >= BAY.minZ - slack &&
      c.z <= BAY.maxZ + slack &&
      !touches(c, PIER, slack) &&
      !touches(c, PIER_HEAD, slack),
  );

/** How much of a slide's speed comes back as speed ahead. */
const CARVE = 0.92;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** One moment at the wheel. `solid`: the other boats about. */
export function stepBoat(
  pose: BoatPose,
  input: BoatInput,
  model: BoatModel,
  dt: number,
  solid: readonly Circle[] = [],
): BoatStep {
  const throttle = clamp(input.throttle, -1, 1);
  const steer = clamp(input.steer, -1, 1);
  const top = model.maxSpeed * (input.boost ? BOAT_BOOST : 1);
  let ahead = boatSpeed(pose);
  // Water slows it down by itself; going the other way on the motor slows it quicker.
  if (throttle > 0) ahead += throttle * model.accel * (ahead < 0 ? 2 : 1) * dt;
  else if (throttle < 0) ahead += throttle * model.accel * (ahead > 0 ? 1.5 : 0.7) * dt;
  else ahead -= Math.sign(ahead) * Math.min(Math.abs(ahead), (1 + Math.abs(ahead) * 0.3) * dt);
  if (ahead > top) ahead = Math.max(top, ahead - model.accel * 1.5 * dt);
  ahead = Math.max(-model.maxSpeed * 0.25, ahead);
  const slid = pose.vx * Math.cos(pose.rotY) - pose.vz * Math.sin(pose.rotY);
  const across = slid * Math.exp(-model.grip * dt);
  // Most of what it loses sliding, the hull turns into going forward: a corner costs a little.
  if (ahead > 0)
    ahead = Math.min(top, Math.hypot(ahead, Math.sqrt(slid ** 2 - across ** 2) * CARVE));
  // The velocity's kept as the nose comes round, and that's the slide.
  const [sin, cos] = [Math.sin(pose.rotY), Math.cos(pose.rotY)];
  const vx = sin * ahead + cos * across;
  const vz = cos * ahead - sin * across;
  // A motor pushes the stern round even at a crawl; drifting, there's nothing to steer with.
  const bite = clamp(ahead / 7, -1, 1) || 0;
  const push = throttle && Math.abs(bite) < 0.35 ? 0.35 * Math.sign(throttle) : bite;
  const rotY = pose.rotY + steer * model.turn * push * dt;

  /** Into another boat, and getting nearer (one that's too close already doesn't hold it). */
  const bumps = (at: BoatPlace) => {
    const now = boatHull(at, model);
    const was = boatHull(pose, model);
    return solid.some((o) =>
      now.some((c, i) => {
        const d = Math.hypot(c.x - o.x, c.z - o.z);
        return d < c.r + o.r && d < Math.hypot(was[i]!.x - o.x, was[i]!.z - o.z) - 1e-9;
      }),
    );
  };
  const ok = (at: BoatPlace) => boatFits(at, model) && !bumps(at);
  const to = { x: pose.x + vx * dt, z: pose.z + vz * dt };
  const turned = ok({ x: pose.x, z: pose.z, rotY }) ? rotY : pose.rotY;
  for (const r of [rotY, pose.rotY]) {
    if (ok({ ...to, rotY: r })) return { ...to, rotY: r, vx, vz };
  }
  // Something's in the way: along it if it can, and off it with a bounce.
  const slides = [
    { x: to.x, z: pose.z, rotY: turned, vx, vz: -vz * 0.3, hit: Math.abs(vz) },
    { x: pose.x, z: to.z, rotY: turned, vx: -vx * 0.3, vz, hit: Math.abs(vx) },
    {
      x: pose.x,
      z: pose.z,
      rotY: turned,
      vx: -vx * 0.3,
      vz: -vz * 0.3,
      hit: Math.hypot(vx, vz),
    },
  ];
  const { hit, ...next } = slides.find((s) => ok(s)) ?? slides[2]!;
  return hit >= BOAT_CRASH_SPEED ? { ...next, crash: hit } : next;
}

/** How far someone is from a boat's side (0: touching it). */
export const fromBoat = (p: { x: number; z: number }, at: BoatPlace, model: BoatModel): number =>
  Math.max(0, Math.min(...boatHull(at, model).map((c) => Math.hypot(p.x - c.x, p.z - c.z) - c.r)));

/** You can step across onto the pier from this near it (m). */
const STEP_ACROSS = 2.4;

/**
 * Where you might get out, best first: up on the pier if it's alongside, or else over the side
 * into the water (none of that if you're out past the buoys: it's too far to swim).
 */
export function boatExits(at: BoatPlace, model: BoatModel): Array<{ x: number; z: number }> {
  const inset = 0.8;
  const spots = [PIER, PIER_HEAD]
    .map((r) => ({
      x: clamp(at.x, r.minX + inset, r.maxX - inset),
      z: clamp(at.z, r.minZ + inset, r.maxZ - inset),
    }))
    .filter((p) => fromBoat(p, at, model) <= STEP_ACROSS)
    .sort((a, b) => fromBoat(a, at, model) - fromBoat(b, at, model));
  const [sin, cos] = [Math.sin(at.rotY), Math.cos(at.rotY)];
  const out = model.width / 2 + 0.7;
  const back = model.length / 2 + 0.7;
  const sides = [
    { x: at.x + cos * out, z: at.z - sin * out },
    { x: at.x - cos * out, z: at.z + sin * out },
    { x: at.x - sin * back, z: at.z - cos * back },
    { x: at.x + sin * back, z: at.z + cos * back },
  ].filter((p) => inSea(p.x, p.z));
  return [...spots, ...sides];
}

/** Where the police put somebody they've fished out: on the sand, level with where they were. */
export const washedUp = (z: number) =>
  [0, 3, -3, 6, -6, 9, -9].map((dz) => ({
    x: BEACH.minX + 3,
    z: clamp(z + dz, BEACH.minZ + 2, BEACH.maxZ - 2),
  }));
