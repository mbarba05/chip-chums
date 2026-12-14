/**
 * Townsfolk: critters who live in the houses and walk the sidewalks. They
 * come out of their front doors, read the paper on a bench, look in the shop
 * windows, drop in on a neighbor, and go home again.
 *
 * Nobody sends where they are: each one follows a fixed loop, and where they
 * are is worked out from the clock (`pedestrianPose`). Every player sees the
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
  STOREFRONT_Z,
  STOREFRONTS,
  TOWN_BENCHES,
  TOWN_EDGE,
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
const WALK_EDGE = TOWN_EDGE - 4;

/** How far round the fountain its path runs. */
const FOUNTAIN_RING = FOUNTAIN.r + 2.7;

/** Where a side street's sidewalks run: their middles, either side of the road. */
const WALK_OFFSET = LANE_ROAD / 2 + LANE_SIDEWALK / 2;

function sidewalkLines(): Line[] {
  const lines: Line[] = [
    [
      { x: -WALK_EDGE, z: MAIN_NORTH },
      { x: WALK_EDGE, z: MAIN_NORTH },
    ],
    [
      { x: -WALK_EDGE, z: MAIN_SOUTH },
      { x: WALK_EDGE, z: MAIN_SOUTH },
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
  for (const street of SIDE_STREETS) {
    // A street that runs into another stops at that one's near sidewalk.
    const start = street.joins.from
      ? street.id === 'maple'
        ? MAIN_NORTH
        : sideOf('oak').at + WALK_OFFSET
      : street.from + 2;
    const end = street.joins.to ? sideOf('oak').at - WALK_OFFSET : street.to - 2;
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

export const SIDEWALKS = new Sidewalks(sidewalkLines(), [
  ...HOUSES.map((h) => h.gate),
  ...BENCH_SPOTS.map((b) => b.front),
  ...WINDOWS,
]);
// A house's path runs from its gate on to the doorstep.
for (const h of HOUSES) SIDEWALKS.join(h.gate, h.door);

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
  /** The day, round and round. */
  legs: Leg[];
  /** How long one round takes (seconds). */
  period: number;
  /** Where in the round they are at time 0, so they don't all set off together. */
  offset: number;
}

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
];
const FURS = ['#ff9f3a', '#f5f0e6', '#9aa0b5', '#a0703a', '#ff7aa8', '#5b5b6e', '#d9a066'];
const OUTFITS = ['#3cc6c0', '#d9344a', '#4b8bff', '#ffc83d', '#7b4bd1', '#2fae64', '#ff8a3d'];

function lookFor(random: () => number): Avatar {
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!;
  const some = <T>(xs: readonly T[], chance: number) => (random() < chance ? pick(xs) : undefined);
  const avatar: Avatar = {
    species: pick(SPECIES),
    fur: pick(FURS),
    outfit: pick(OUTFITS),
    top: pick(TOPS),
    fit: pick(FITS),
    hat: some(HATS, 0.5),
    hatColor: pick(ACCESSORY_COLORS).color,
    eyewear: some(EYEWEAR, 0.3),
    hair: some(HAIRSTYLES, 0.4),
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

function plan(i: number): Pedestrian {
  const random = seeded(7919 * (i + 1));
  const home = HOUSES[(i * 5) % HOUSES.length]!;
  const speed = 1.2 + random() * 0.5;
  const legs: Leg[] = [];
  let here: Point = home.door;
  const walkTo = (to: Point) => {
    const path = SIDEWALKS.route(here, to);
    let length = 0;
    for (let j = 1; j < path.length; j++)
      length += Math.hypot(path[j]!.x - path[j - 1]!.x, path[j]!.z - path[j - 1]!.z);
    legs.push({ kind: 'walk', path, seconds: length / speed, speed });
    here = to;
  };
  const stay = (activity: 'read' | 'browse' | 'inside', at: Point, rotY: number, seconds: number) =>
    legs.push({ kind: 'stay', activity, at, rotY, seconds });

  // Each townsperson has a bench of their own, so two never sit in the same seat.
  const bench = BENCH_SPOTS[(i * 7) % BENCH_SPOTS.length]!;
  const errands: Array<() => void> = [
    () => {
      walkTo(bench.front);
      stay('read', bench.seat, bench.seat.rotY, 30 + random() * 40);
    },
    () => {
      const w = WINDOWS[Math.floor(random() * WINDOWS.length)]!;
      walkTo(w);
      stay('browse', w, w.rotY, 6 + random() * 10);
    },
    () => {
      // Drop in on a neighbor.
      const friend = HOUSES[Math.floor(random() * HOUSES.length)]!;
      if (friend === home) return;
      walkTo(friend.door);
      stay('inside', friend.door, friend.rotY + Math.PI, 15 + random() * 25);
    },
  ];
  stay('inside', home.door, home.rotY + Math.PI, 20 + random() * 50);
  // Out for a paper on the bench, plus a couple of other errands in some order.
  const order = [0, 1 + Math.floor(random() * 2), 1 + Math.floor(random() * 2)];
  if (random() < 0.5) order.reverse();
  for (const e of order) errands[e]!();
  walkTo(home.door);
  const period = legs.reduce((t, l) => t + l.seconds, 0);
  return {
    id: `townie-${i + 1}`,
    name: NAMES[i]!,
    avatar: lookFor(random),
    home,
    legs,
    period,
    offset: random() * period,
  };
}

export const PEDESTRIANS: Pedestrian[] = Array.from({ length: PEDESTRIAN_COUNT }, (_, i) =>
  plan(i),
);

/** Where a townsperson is, and what they're doing, at `seconds` on the shared clock. */
export function pedestrianPose(p: Pedestrian, seconds: number): PedestrianPose {
  let t = (((seconds + p.offset) % p.period) + p.period) % p.period;
  for (const leg of p.legs) {
    if (t > leg.seconds) {
      t -= leg.seconds;
      continue;
    }
    if (leg.kind === 'stay') return { ...leg.at, rotY: leg.rotY, activity: leg.activity, speed: 0 };
    let d = t * leg.speed;
    for (let j = 1; j < leg.path.length; j++) {
      const a = leg.path[j - 1]!;
      const b = leg.path[j]!;
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (d <= length || j === leg.path.length - 1) {
        const k = length > 0 ? Math.min(1, d / length) : 1;
        return {
          x: a.x + (b.x - a.x) * k,
          z: a.z + (b.z - a.z) * k,
          rotY: facing(a, b),
          activity: 'walk',
          speed: leg.speed,
        };
      }
      d -= length;
    }
  }
  // Rounding at the very end of the day: home.
  return { ...p.home.door, rotY: p.home.rotY + Math.PI, activity: 'inside', speed: 0 };
}
