/**
 * Townsfolk: critters who live in the houses and walk the sidewalks. They
 * come out of their front doors, read the paper on a bench, look in the shop
 * windows, drop in on a neighbor, and go home again.
 *
 * Nobody sends where they are: where they are is worked out from the clock
 * (`pedestrianPose`). Their time comes in stretches of a quarter of an hour, each
 * planned afresh from a seed: which errands, in what order, for how long, or
 * whether to stay in. Each stretch starts and ends at home, so they always come
 * and go by their own front door, but no two stretches are the same. Every player sees the
 * same townsfolk in the same places without a byte on the network, and the
 * server doesn't have to know they exist. They're scenery: you walk through
 * them, and they hop out of the way of cars (see the client).
 */
import {
  ACCESSORY_COLORS,
  EYEWEAR,
  FACIAL_HAIR,
  FITS,
  HAIR_COLORS,
  HAIRSTYLES,
  HATS,
  TOPS,
} from '../core/wardrobe';
import { SPECIES, type Avatar } from '../protocol/messages';
import {
  FOUNTAIN,
  HOUSES,
  LANE_ROAD,
  LANE_SIDEWALK,
  PARK_GATE,
  ROAD,
  SIDE_STREETS,
  LAMP_ROOM,
  SIGN_POSTS,
  STREET_LAMPS,
  SIGNAL_POSTS,
  CURB_THINGS,
  POST_ROOM,
  type Circle,
  type SideStreet,
  STOREFRONT_Z,
  STOREFRONTS,
  TOWN_BENCHES,
  MAIN_EAST,
  MAIN_WEST,
  localPoint,
  storefrontAt,
  streetPoint,
  type House,
  type LoungeSeat,
} from './layout';

interface Point {
  x: number;
  z: number;
}

// ------------------------------------------------------------------ the sidewalks

/** A stretch of sidewalk (or path) between two points. */
type Line = [Point, Point];

/** Main Street's sidewalks run along these lines; the casino's crosswalk joins them. */
const MAIN_NORTH = (ROAD.maxZ + STOREFRONT_Z) / 2;
const MAIN_SOUTH = ROAD.minZ - 2;
const WALK_WEST = MAIN_WEST + 4;
const WALK_EAST = MAIN_EAST - 4;

/** How far round the fountain its path runs. */
const FOUNTAIN_RING = FOUNTAIN.r + 2.7;

/** Where a side street's sidewalks run: their middles, either side of the road. */
const WALK_OFFSET = LANE_ROAD / 2 + LANE_SIDEWALK / 2;

function sidewalkLines(): Line[] {
  const lines: Line[] = [
    [
      { x: WALK_WEST, z: MAIN_NORTH },
      { x: WALK_EAST, z: MAIN_NORTH },
    ],
    [
      { x: WALK_WEST, z: MAIN_SOUTH },
      { x: WALK_EAST, z: MAIN_SOUTH },
    ],
    // The crosswalk from the casino's doors.
    [
      { x: 0, z: MAIN_SOUTH },
      { x: 0, z: MAIN_NORTH },
    ],
    // Into Chip Park, up to the path round the fountain.
    [
      { x: (PARK_GATE.minX + PARK_GATE.maxX) / 2, z: MAIN_NORTH },
      { x: FOUNTAIN.x, z: FOUNTAIN.z - FOUNTAIN_RING },
    ],
  ];
  // The path round the fountain, in eight straight pieces.
  const ring = (k: number) => ({
    x: FOUNTAIN.x + Math.sin((k * Math.PI) / 4) * FOUNTAIN_RING,
    z: FOUNTAIN.z + Math.cos((k * Math.PI) / 4) * FOUNTAIN_RING,
  });
  for (let k = 0; k < 8; k++) lines.push([ring(k), ring(k + 1)]);
  const sideOf = (id: string) => SIDE_STREETS.find((s) => s.id === id)!;
  // A cross street at `at` along this one, that reaches across it.
  const crossing = (street: SideStreet, at: number) =>
    SIDE_STREETS.find(
      (o) =>
        o.along !== street.along &&
        Math.abs(o.at - at) <= LANE_ROAD &&
        Math.min(o.from, o.to) <= street.at + LANE_ROAD &&
        Math.max(o.from, o.to) >= street.at - LANE_ROAD,
    );
  for (const street of SIDE_STREETS) {
    // A street that runs into another stops at that one's near sidewalk.
    // The street it comes out of at its start (Main Street, for Maple Lane).
    const outOf = crossing(street, street.from);
    const start = street.joins.from
      ? street.id === 'maple' || !outOf
        ? MAIN_NORTH
        : outOf.at + WALK_OFFSET
      : street.from + 2;
    // The street it runs into at its far end (Maple and Birch: Oak; Birch: Speedway Drive).
    const into = crossing(street, street.to);
    const end = street.joins.to && into ? into.at - WALK_OFFSET : street.to - 2;
    for (const side of [-1, 1])
      lines.push([
        streetPoint(street, start, side * WALK_OFFSET),
        streetPoint(street, end, side * WALK_OFFSET),
      ]);
  }
  // Crossing Oak Street where Maple and Birch Lanes meet it.
  const oak = sideOf('oak');
  for (const x of [sideOf('maple').at, sideOf('birch').at])
    lines.push([
      { x, z: oak.at - WALK_OFFSET },
      { x, z: oak.at + WALK_OFFSET },
    ]);
  // And Ash Street, at the tops of Pine and Birch Lanes.
  const ash = sideOf('ash');
  for (const x of [sideOf('pine').at, sideOf('birch').at])
    lines.push([
      { x, z: ash.at - WALK_OFFSET },
      { x, z: ash.at + WALK_OFFSET },
    ]);
  // And Sunset Boulevard, at the tops of Spruce and Juniper Lanes by Airport Road and at King Street.
  const sunset = sideOf('sunset');
  for (const id of ['spruce', 'juniper', 'airport', 'king'])
    lines.push([
      { x: sideOf(id).at, z: sunset.at - WALK_OFFSET },
      { x: sideOf(id).at, z: sunset.at + WALK_OFFSET },
    ]);
  return lines;
}

/** Where a point lands on a line (clamped to its ends), and how far that is. */
function project(p: Point, [a, b]: Line): { at: Point; distance: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  const at = { x: a.x + dx * t, z: a.z + dz * t };
  return { at, distance: Math.hypot(p.x - at.x, p.z - at.z) };
}

const key = (p: Point) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`;

/**
 * The sidewalk network: points joined where you can walk between them. Built
 * from the lines, with a stop wherever another line or a doorway meets them.
 */
export class Sidewalks {
  readonly points: Point[] = [];
  private readonly ids = new Map<string, number>();
  private readonly edges: Array<Array<{ to: number; length: number }>> = [];
  private readonly routes = new Map<string, Point[]>();

  constructor(lines: Line[], places: Point[]) {
    // Every point that lies on a line is a stop along it.
    const stops = lines.map(() => [] as Point[]);
    const ends = lines.flat();
    lines.forEach((line, i) => {
      for (const p of ends) if (project(p, line).distance < 0.01) stops[i]!.push(p);
    });
    // Each place joins the sidewalk nearest it, by a short path.
    for (const place of places) {
      let best = { line: 0, at: place, distance: Infinity };
      lines.forEach((line, i) => {
        const hit = project(place, line);
        if (hit.distance < best.distance) best = { line: i, ...hit };
      });
      stops[best.line]!.push(best.at);
      this.join(best.at, place);
    }
    lines.forEach(([a], i) => {
      const along = stops[i]!.sort(
        (p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z),
      );
      for (let j = 1; j < along.length; j++) this.join(along[j - 1]!, along[j]!);
    });
  }

  private id(p: Point): number {
    const k = key(p);
    let id = this.ids.get(k);
    if (id === undefined) {
      id = this.points.length;
      this.ids.set(k, id);
      this.points.push({ x: p.x, z: p.z });
      this.edges.push([]);
    }
    return id;
  }

  /** Join two points with a path (a new point joins the network). */
  join(a: Point, b: Point): void {
    const i = this.id(a);
    const j = this.id(b);
    if (i === j) return;
    const length = Math.hypot(a.x - b.x, a.z - b.z);
    this.edges[i]!.push({ to: j, length });
    this.edges[j]!.push({ to: i, length });
  }

  /** Whether a point is on the network. */
  has(p: Point): boolean {
    return this.ids.has(key(p));
  }

  /** The shortest walk from one place to another, as the points along it (both ends included). */
  route(from: Point, to: Point): Point[] {
    const k = `${key(from)}>${key(to)}`;
    const cached = this.routes.get(k);
    if (cached) return cached;
    const start = this.ids.get(key(from));
    const goal = this.ids.get(key(to));
    if (start === undefined || goal === undefined) throw new Error('Not on the sidewalks');
    const dist = this.points.map(() => Infinity);
    const prev = this.points.map(() => -1);
    const done = this.points.map(() => false);
    dist[start] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < dist.length; i++)
        if (!done[i] && (u === -1 || dist[i]! < dist[u]!)) u = i;
      if (u === -1 || dist[u] === Infinity || u === goal) break;
      done[u] = true;
      for (const e of this.edges[u]!) {
        const d = dist[u]! + e.length;
        if (d < dist[e.to]!) {
          dist[e.to] = d;
          prev[e.to] = u;
        }
      }
    }
    if (dist[goal] === Infinity) throw new Error('No way there');
    const path: Point[] = [];
    for (let u = goal; u !== -1; u = prev[u]!) path.unshift(this.points[u]!);
    this.routes.set(k, path);
    return path;
  }
}

// ------------------------------------------------------------------ places to go

/** A bench seat, and the spot just in front of it where you stand to sit down. */
interface BenchSpot {
  seat: LoungeSeat;
  front: Point;
}
const BENCH_SPOTS: BenchSpot[] = TOWN_BENCHES.flatMap((b) => b.seats).map((seat) => ({
  seat,
  front: localPoint(seat, 0, 0.7),
}));

/** Where you stand to look in a shop window, facing it. */
const WINDOWS: Array<Point & { rotY: number }> = STOREFRONTS.map((_, i) => ({
  x: storefrontAt(i).x - 2,
  z: STOREFRONT_Z - 0.8,
  rotY: 0,
}));

let sidewalkNetwork: Sidewalks | null = null;
/**
 * The town's sidewalk network. Built the first time it's asked for, not when this module
 * loads: it's a lot of work, and the server (which never needs it) must start up fast.
 */
export function sidewalks(): Sidewalks {
  if (sidewalkNetwork) return sidewalkNetwork;
  const net = new Sidewalks(sidewalkLines(), [
    ...HOUSES.map((h) => h.gate),
    ...BENCH_SPOTS.map((b) => b.front),
    ...WINDOWS,
  ]);
  // A house's path runs from its gate on to the doorstep.
  for (const h of HOUSES) net.join(h.gate, h.door);
  return (sidewalkNetwork = net);
}

// ------------------------------------------------------------------ their days

/** What a townsperson is doing right now. */
export type PedestrianActivity = 'walk' | 'read' | 'browse' | 'inside';

export interface PedestrianPose {
  x: number;
  z: number;
  rotY: number;
  activity: PedestrianActivity;
  /** Walking speed (0 when standing or sitting). */
  speed: number;
}

/** A piece of the day: a walk along a path, or staying put somewhere. */
type Leg =
  | { kind: 'walk'; path: Point[]; seconds: number; speed: number }
  | {
      kind: 'stay';
      activity: 'read' | 'browse' | 'inside';
      at: Point;
      rotY: number;
      seconds: number;
    };

export interface Pedestrian {
  id: string;
  name: string;
  avatar: Avatar;
  home: House;
  /** Their own bench seat, so two never sit in the same one. */
  bench: BenchSpot;
  /** Walking speed (m/s). */
  speed: number;
  /** How much they like staying in (0–1): homebodies go out less, and for less long. */
  homebody: number;
  /** Shifts their stretches, so they don't all set off together. */
  offset: number;
  /** Seeds their plans. */
  seed: number;
}

/** How long one stretch of a townsperson's time is (seconds). */
export const OUTING_SECONDS = 900;

/** A small seeded random number generator (mulberry32): the same numbers everywhere. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = [
  'Mrs. Whiskers',
  'Old Barnaby',
  'Hazel',
  'Rufus',
  'Penny',
  'Mr. Pebble',
  'Daisy',
  'Gus',
  'Wren',
  'Otis',
  'Mabel',
  'Ferdinand',
  'Poppy',
  'Basil',
  'Tilly',
  'Chester',
  'Nell',
  'Moose',
  'Clover',
  'Mr. Biscuit',
  'Juniper',
  'Waffles',
  'Grandma Plum',
  'Dexter',
  'Pip',
  'Marigold',
  'Bramble',
  'Cocoa',
  'Sir Wiggles',
  'Ivy',
  'Nutmeg',
  'Barley',
  'Rosie',
  'Duke',
  'Pickles',
  'Fern',
];
const FURS = ['#ff9f3a', '#f5f0e6', '#9aa0b5', '#a0703a', '#ff7aa8', '#5b5b6e', '#d9a066'];
const OUTFITS = ['#3cc6c0', '#d9344a', '#4b8bff', '#ffc83d', '#7b4bd1', '#2fae64', '#ff8a3d'];

/** A random townsfolk look (for pedestrians, and fans in the stands). */
export function lookFor(random: () => number): Avatar {
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!;
  const some = <T>(xs: readonly T[], chance: number) => (random() < chance ? pick(xs) : undefined);
  const avatar: Avatar = {
    species: pick(SPECIES),
    fur: pick(FURS),
    outfit: pick(OUTFITS),
    top: pick(TOPS),
    fit: pick(FITS),
    hat: some(HATS, 0.3),
    hatColor: pick(ACCESSORY_COLORS).color,
    eyewear: some(EYEWEAR, 0.3),
    hair: some(HAIRSTYLES, 0.8),
    hairColor: some(HAIR_COLORS, 0.6)?.color,
    facial: some(FACIAL_HAIR, 0.3),
  };
  for (const k of Object.keys(avatar) as (keyof Avatar)[])
    if (avatar[k] === undefined) delete avatar[k];
  return avatar;
}

const facing = (from: Point, to: Point) => Math.atan2(to.x - from.x, to.z - from.z);

/** How many townsfolk there are: one to a house, for most of the houses. */
export const PEDESTRIAN_COUNT = NAMES.length;

function pathLength(path: Point[]): number {
  let length = 0;
  for (let j = 1; j < path.length; j++)
    length += Math.hypot(path[j]!.x - path[j - 1]!.x, path[j]!.z - path[j - 1]!.z);
  return length;
}

/** Each townsperson's bench: the nearest one to home (along the sidewalks) nobody has yet. */
const taken = new Set<BenchSpot>();
function benchNear(home: House): BenchSpot {
  let best: BenchSpot | null = null;
  let bestLength = Infinity;
  // No walk is shorter than the straight line: nearest first, and stop once none can beat it.
  const straight = (b: BenchSpot) => Math.hypot(b.front.x - home.door.x, b.front.z - home.door.z);
  const free = BENCH_SPOTS.filter((b) => !taken.has(b)).map((b) => ({ b, least: straight(b) }));
  for (const { b, least } of free.sort((p, q) => p.least - q.least)) {
    if (least >= bestLength) break;
    const length = pathLength(sidewalks().route(home.door, b.front));
    if (length < bestLength) [best, bestLength] = [b, length];
  }
  taken.add(best!);
  return best!;
}

function townsperson(i: number): Pedestrian {
  const random = seeded(7919 * (i + 1));
  const speed = 1.2 + random() * 0.5;
  const homebody = random();
  const home = HOUSES[(i * 5) % HOUSES.length]!;
  return {
    id: `townie-${i + 1}`,
    name: NAMES[i]!,
    avatar: lookFor(random),
    home,
    bench: benchNear(home),
    speed,
    homebody,
    offset: random() * OUTING_SECONDS,
    seed: 7919 * (i + 1),
  };
}

/** One stretch: indoors at home until `leave`, then the legs, then home again. */
interface Outing {
  leave: number;
  legs: Leg[];
}

/** Places anyone might wander past on a stroll: the gates, shop windows and benches. */
const STROLL_SPOTS: Point[] = [
  ...HOUSES.map((h) => h.gate),
  ...WINDOWS,
  ...BENCH_SPOTS.map((b) => b.front),
];

/** What a townsperson does in their `k`th stretch of time. */
function planOuting(p: Pedestrian, k: number): Outing {
  const random = seeded((p.seed ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0);
  // Some stretches they just stay in, homebodies more often.
  if (random() < 0.04 + p.homebody * 0.08) return { leave: OUTING_SECONDS, legs: [] };
  const home = p.home;
  // Time to spend out, leaving some at home either side.
  const benchTrip = (2 * pathLength(sidewalks().route(home.door, p.bench.front))) / p.speed;
  // Always time enough to get to their bench and read a while, however far it is.
  const budget = Math.min(
    OUTING_SECONDS - 40,
    Math.max(benchTrip + 90, OUTING_SECONDS * (0.6 + random() * 0.35) * (1 - p.homebody * 0.25)),
  );
  const legs: Leg[] = [];
  let here: Point = home.door;
  let used = 0;
  const walk = (from: Point, to: Point): Leg => {
    const path = sidewalks().route(from, to);
    return { kind: 'walk', path, seconds: pathLength(path) / p.speed, speed: p.speed };
  };
  /** Add an errand if there's time to do it and still walk home; false if not. */
  const errand = (to: Point, then: Leg | null): boolean => {
    const there = walk(here, to);
    const back = walk(to, home.door);
    const cost = there.seconds + (then?.seconds ?? 0);
    if (used + cost + back.seconds > budget) return false;
    legs.push(there);
    if (then) legs.push(then);
    used += cost;
    here = to;
    return true;
  };
  const stay = (
    activity: 'read' | 'browse' | 'inside',
    at: Point,
    rotY: number,
    seconds: number,
  ): Leg => ({
    kind: 'stay',
    activity,
    at,
    rotY,
    seconds,
  });
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!;
  // Neighbors and strolls stay round their own part of town (it's a big town).
  const nearby = <T extends Point>(xs: readonly T[]) =>
    [...xs]
      .sort(
        (a, b) =>
          Math.hypot(a.x - home.door.x, a.z - home.door.z) -
          Math.hypot(b.x - home.door.x, b.z - home.door.z),
      )
      .slice(0, 14);
  // Out for most of the stretch: a good few errands, as many as fit.
  const errands = 3 + Math.floor(random() * 4);
  for (let n = 0, tries = 0; n < errands && tries < 14; tries++) {
    const roll = random();
    let done: boolean;
    if (roll < 0.3) {
      done = errand(
        p.bench.front,
        stay('read', p.bench.seat, p.bench.seat.rotY, 25 + random() * 70),
      );
    } else if (roll < 0.55) {
      const w = pick(WINDOWS);
      done = errand(w, stay('browse', w, w.rotY, 5 + random() * 14));
    } else if (roll < 0.75) {
      // Drop in on a neighbor.
      const friend = pick(nearby(HOUSES.map((h) => ({ ...h.door, h })))).h;
      done =
        friend !== home &&
        errand(friend.door, stay('inside', friend.door, friend.rotY + Math.PI, 15 + random() * 40));
    } else {
      // A stroll: somewhere along the way, then on with the day.
      done = errand(pick(nearby(STROLL_SPOTS)), null);
    }
    if (done) n++;
  }
  if (legs.length === 0) return { leave: OUTING_SECONDS, legs: [] };
  const back = walk(here, home.door);
  legs.push(back);
  used += back.seconds;
  // Leave at some point that still gets them back in before the stretch ends.
  const slack = Math.max(0, OUTING_SECONDS - used - 20);
  return { leave: 10 + random() * slack, legs };
}

/** The last stretch worked out for each townsperson (poses are asked for every frame). */
const outings = new Map<string, { k: number; outing: Outing }>();
function outingOf(p: Pedestrian, k: number): Outing {
  const cached = outings.get(p.id);
  if (cached?.k === k) return cached.outing;
  const outing = planOuting(p, k);
  outings.set(p.id, { k, outing });
  return outing;
}

let townspeople: Pedestrian[] | null = null;
/** Everyone who lives in town (worked out on first use, like the sidewalks). */
export function pedestrians(): Pedestrian[] {
  return (townspeople ??= Array.from({ length: PEDESTRIAN_COUNT }, (_, i) => townsperson(i)));
}

/** Where their day has got to, before anyone makes room for anyone else. */
interface Place extends PedestrianPose {
  /**
   * How far to step aside, and which way is "right" for that: `free` while walking along,
   * `still` at a shop window (their right hand while looking in). In between, some of each.
   */
  free: number;
  still: number;
  stillX: number;
  stillZ: number;
}

/** How far ahead and behind the path is averaged over, so they walk round a corner. */
const CORNER = 0.7;
/** They keep to the right by about this much, so two who meet pass by. */
const KEEP_RIGHT = 0.3;
/** How near its end a walk comes back to the middle of the path. */
const EASE = 1.6;

/** A point `d` along a path. */
function along(path: Point[], d: number): Point {
  if (d <= 0) return path[0]!;
  for (let j = 1; j < path.length; j++) {
    const a = path[j - 1]!;
    const b = path[j]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (d <= length && length > 0)
      return { x: a.x + ((b.x - a.x) * d) / length, z: a.z + ((b.z - a.z) * d) / length };
    d -= length;
  }
  return path[path.length - 1]!;
}

const smooth = (t: number) => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

function placeOf(p: Pedestrian, seconds: number): Place {
  const at = seconds + p.offset;
  const k = Math.floor(at / OUTING_SECONDS);
  const { leave, legs } = outingOf(p, k);
  const nowhere = { free: 0, still: 0, stillX: 0, stillZ: 0 };
  const indoors = {
    ...p.home.door,
    rotY: p.home.rotY + Math.PI,
    activity: 'inside' as const,
    speed: 0,
    ...nowhere,
  };
  let t = at - k * OUTING_SECONDS - leave;
  if (t < 0) return indoors;
  for (const [i, leg] of legs.entries()) {
    if (t > leg.seconds) {
      t -= leg.seconds;
      continue;
    }
    // Looking in a window: room for the next person along it is to their right and left.
    const right = (rotY: number) => ({ stillX: -Math.cos(rotY), stillZ: Math.sin(rotY) });
    if (leg.kind === 'stay')
      return {
        ...leg.at,
        rotY: leg.rotY,
        activity: leg.activity,
        speed: 0,
        ...nowhere,
        ...(leg.activity === 'browse' ? { still: 1, ...right(leg.rotY) } : {}),
      };
    const length = pathLength(leg.path);
    const d = Math.min(length, t * leg.speed);
    const behind = along(leg.path, d - CORNER);
    const ahead = along(leg.path, d + CORNER);
    const mid = along(leg.path, d);
    // At either end back on the path itself: a door, a bench, or a place at a window.
    const before = legs[i - 1];
    const after = legs[i + 1];
    const out = smooth(d / EASE);
    const home = smooth((length - d) / EASE);
    const window = [
      before?.kind === 'stay' && before.activity === 'browse' ? { leg: before, by: 1 - out } : null,
      after?.kind === 'stay' && after.activity === 'browse' ? { leg: after, by: 1 - home } : null,
    ]
      .filter((w) => w !== null)
      .sort((a, b) => b.by - a.by)[0];
    // Rounded only away from the ends, so it starts and stops exactly where it should.
    const round = 0.5 * Math.min(out, home);
    return {
      x: mid.x * (1 - round) + ((behind.x + ahead.x) / 2) * round,
      z: mid.z * (1 - round) + ((behind.z + ahead.z) / 2) * round,
      rotY: facing(behind, ahead),
      activity: 'walk',
      speed: leg.speed,
      free: Math.min(out, home),
      still: window?.by ?? 0,
      ...(window ? right(window.leg.rotY) : { stillX: 0, stillZ: 0 }),
    };
  }
  // Back home for the rest of the stretch.
  return indoors;
}

/** Closer than this to someone, they start to step aside. */
const NOTICE = 2.6;
/** How far each of two steps aside to pass the other. */
const ASIDE = 0.55;
/** The furthest off the middle of the path they go (or they'd walk into lamps and benches). */
const PATH_ROOM = 0.62;
/** The furthest along from the middle of a shop window. */
const WINDOW_ROOM = 1.65;

/** What stands on the sidewalks: stepping aside mustn't mean into a lamp or a bench. */
const POSTS: Circle[] = [
  ...SIGN_POSTS,
  ...STREET_LAMPS.map((l) => ({ x: l.x, z: l.z, r: LAMP_ROOM })),
  ...SIGNAL_POSTS.map((p) => ({ x: p.x, z: p.z, r: POST_ROOM })),
  ...CURB_THINGS.map((c) => ({ x: c.x, z: c.z, r: c.room })),
  ...TOWN_BENCHES.flatMap((b) => b.solid),
];
/**
 * Moves `p` sideways (along their right hand, `right`) out of any post it's in: always to the
 * side of it that `path` goes by, so nobody stepping aside flips from one side to the other.
 */
function clearOfPosts(p: Point, path: Point, right: Point): void {
  for (const o of POSTS) {
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    const r = o.r + 0.02;
    if (Math.abs(dx) >= r || Math.abs(dz) >= r) continue;
    if (Math.hypot(dx, dz) >= r) continue;
    const across = dx * right.x + dz * right.z;
    const along = dx * right.z - dz * right.x;
    const side = (path.x - o.x) * right.x + (path.z - o.z) * right.z < 0 ? -1 : 1;
    const by = side * Math.sqrt(r * r - along * along) - across;
    p.x += right.x * by;
    p.z += right.z * by;
  }
}

/** Everyone's places at one moment (they're asked for one by one, all at the same time). */
let moment: { seconds: number; places: Place[] } | null = null;

/**
 * Where a townsperson is, and what they're doing, at `seconds` on the shared clock. They keep
 * to the right, step aside for each other and stand side by side at a window; all of it
 * worked out from where everyone is at that moment, so it's still the same on every screen.
 */
export function pedestrianPose(p: Pedestrian, seconds: number): PedestrianPose {
  const everyone = pedestrians();
  if (moment?.seconds !== seconds)
    moment = { seconds, places: everyone.map((q) => placeOf(q, seconds)) };
  const me = everyone.indexOf(p);
  const at = moment.places[me] ?? placeOf(p, seconds);
  const { x, z, rotY, activity, speed, free, still, stillX, stillZ } = at;
  if (!free && !still) return { x, z, rotY, activity, speed };
  const [fx, fz] = [Math.sin(rotY), Math.cos(rotY)];
  // Their right hand, walking.
  const [rx, rz] = [-fz, fx];
  let walking = KEEP_RIGHT;
  let standing = 0;
  moment.places.forEach((o, i) => {
    if (i === me) return;
    const there = Math.max(o.free, o.still);
    if (!there) return;
    const d = Math.hypot(o.x - x, o.z - z);
    if (d >= NOTICE) return;
    const near = smooth((NOTICE - d) / (NOTICE - 0.9)) * there;
    // Going the same way: one goes left, the other right. Meeting: each to their own right.
    const same = fx * Math.sin(o.rotY) + fz * Math.cos(o.rotY);
    const side = i < me ? 1 : -1;
    walking += near * (same > 0 ? same * side * ASIDE : -same * (ASIDE - KEEP_RIGHT));
    standing += near * o.still * side * ASIDE;
  });
  const w = Math.max(-PATH_ROOM, Math.min(PATH_ROOM, walking)) * free;
  const s = Math.max(-WINDOW_ROOM, Math.min(WINDOW_ROOM, standing)) * still;
  const to = { x: x + rx * w + stillX * s, z: z + rz * w + stillZ * s };
  if (activity === 'walk') clearOfPosts(to, at, { x: rx, z: rz });
  return { ...to, rotY, activity, speed };
}
