/**
 * Chip Speedway, past the east end of Oak Street: an asphalt oval, a twisty
 * dirt track, and out east Ridge Run, a long road course over hills, all
 * inside one fenced lot, with a pit lane by the gate.
 *
 * The lot is flat except round Ridge Run: its road climbs and drops along a
 * height profile, and the grass either side banks down to the flat
 * (terrainHeight), so cars, critters and the camera ride over the hills.
 *
 * Each track is a closed center line, resampled every half meter, so "how
 * far round" and "how far off the line" are quick to look up. Racing on a
 * track is fast; the dirt is a little slower, and the grass between is slow.
 *
 * Rivals (the computer's racers) drive a fixed line at a fixed pace from the
 * start, so like the townsfolk their place is worked out from the clock, and
 * everyone in the race sees them in the same place.
 */
import type { CarModelId } from './cars';
import { DOWNS_STAND } from './downs';
import type { Circle, LoungeSeat, Rect } from './layout';

interface Point {
  x: number;
  z: number;
}

/** The fenced lot the tracks are in. You can drive (slowly, on grass) anywhere inside. */
export const SPEEDWAY: Rect = { minX: 52, maxX: 262, minZ: 82, maxZ: 230 };
/** The gate from the end of Oak Street into the pit lane. */
export const SPEEDWAY_GATE: Rect = { minX: 44, maxX: 54, minZ: 104, maxZ: 116 };
/** The north gate, at the end of Speedway Drive (z 185): the way in to Mud Run and Ridge Run. */
export const SPEEDWAY_NORTH_GATE: Rect = { minX: 46, maxX: 54, minZ: 177, maxZ: 193 };

export type TrackId = 'oval' | 'dirt' | 'ridge';
export const TRACK_IDS: readonly TrackId[] = ['oval', 'dirt', 'ridge'];

export interface Rival {
  name: string;
  model: CarModelId;
  color: string;
  /** Meters per second on the straight (the dirt slows everyone). */
  speed: number;
  /** Which side of the center line it keeps to. */
  lane: number;
}

export interface RaceTrack {
  id: TrackId;
  name: string;
  surface: 'asphalt' | 'dirt';
  width: number;
  laps: number;
  /** The center line, a point every half meter, starting at the start line in the racing direction. */
  line: Point[];
  length: number;
  /** Where cars line up: two by two behind the start line. Players get the front slots. */
  grid: Array<{ x: number; z: number; rotY: number }>;
  /** How far round the checkpoints are (the finish line, at 0, comes last). */
  checkpoints: number[];
  rivals: Rival[];
  /** Hay bales on the outside of the tight corners (solid). */
  bales: Circle[];
  /** How high the road is at each point of `line` (all 0 on a flat track). */
  heights: number[];
  /** The two sides of the grid, this far either side of the center line. */
  gridLane: number;
  /** Cash to enter a race (back if you pull out before the countdown). */
  entry: number;
  /** Cash for finishing 1st, 2nd and 3rd, counting the computer's rivals too. */
  prizes: number[];
}

/** Cars on a grid: players take the front, the computer's rivals fill the rest. */
export const GRID_SLOTS = 8;
/** How far behind the start line a grid slot is (negative: before the line). */
const gridAlong = (slot: number) => -(5 + 7 * Math.floor(slot / 2));

/** What a race pays: 1st triples your entry, 2nd doubles it, 3rd gets it back. */
const prizesFor = (entry: number) => [entry * 3, entry * 2, entry];

/** The prize for a place (1 = first), or 0 off the podium. */
export function racePrize(track: RaceTrack, place: number): number {
  return track.prizes[place - 1] ?? 0;
}

const STEP = 0.5;

/** A closed curve through `points` (Catmull-Rom), as many fine points. */
function smooth(points: Point[], per = 20): Point[] {
  const out: Point[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n]!;
    const p1 = points[i]!;
    const p2 = points[(i + 1) % n]!;
    const p3 = points[(i + 2) % n]!;
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) });
    }
  }
  return out;
}

/** Evenly spaced points round a closed path, starting at its first point. */
function resample(path: Point[]): Point[] {
  const out: Point[] = [path[0]!];
  let carry = 0;
  for (let i = 0; i < path.length; i++) {
    const a = path[i]!;
    const b = path[(i + 1) % path.length]!;
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    let d = STEP - carry;
    while (d <= seg) {
      out.push({ x: a.x + ((b.x - a.x) * d) / seg, z: a.z + ((b.z - a.z) * d) / seg });
      d += STEP;
    }
    carry = seg - (d - STEP);
  }
  // Drop a last point that's right on top of the first.
  const last = out[out.length - 1]!;
  if (Math.hypot(last.x - out[0]!.x, last.z - out[0]!.z) < STEP / 2) out.pop();
  return out;
}

/** The oval: two straights joined by half circles, run anticlockwise (left turns). */
function ovalPath(): Point[] {
  const cx = 72;
  const r = 11;
  const south = 104;
  const north = 148;
  const pts: Point[] = [];
  // Up the west straight from the start line (at its middle), round the north
  // turn, down the east straight, round the south turn and back.
  const startZ = (south + north) / 2;
  for (let z = startZ; z < north; z += 1) pts.push({ x: cx - r, z });
  for (let a = 0; a <= 180; a += 5) {
    const t = (a * Math.PI) / 180;
    pts.push({ x: cx - r * Math.cos(t), z: north + r * Math.sin(t) });
  }
  for (let z = north; z > south; z -= 1) pts.push({ x: cx + r, z });
  for (let a = 0; a <= 180; a += 5) {
    const t = (a * Math.PI) / 180;
    pts.push({ x: cx + r * Math.cos(t), z: south - r * Math.sin(t) });
  }
  for (let z = south; z < startZ; z += 1) pts.push({ x: cx - r, z });
  return pts;
}

/**
 * The dirt track: a winding loop, run from its long east straight. Every bend is at
 * least 8 m round (the track's 4 m half-width can't fold over itself), and stretches
 * side by side stay 15 m apart, center to center.
 */
const DIRT_POINTS: Point[] = [
  { x: 128, z: 112 },
  { x: 128, z: 140 },
  { x: 125.5, z: 154.5 },
  { x: 114, z: 161 },
  { x: 104.5, z: 161 },
  { x: 99.5, z: 154.5 },
  { x: 101.5, z: 143 },
  { x: 107, z: 137 },
  { x: 112.5, z: 130 },
  { x: 112, z: 121.5 },
  { x: 105, z: 114 },
  { x: 100.5, z: 105.5 },
  { x: 102.5, z: 96 },
  { x: 110, z: 91 },
  { x: 122, z: 90.5 },
  { x: 129, z: 97 },
];

/**
 * Ridge Run: a long road course out east. Up the west straight from the start, over the
 * top and down the far side, then in from the bottom corner for a climb up a hill to a
 * hairpin and a plunge back down. Stretches side by side stay 25 m apart, so the banks
 * either side of one never reach another.
 */
const RIDGE_POINTS: Point[] = [
  { x: 150, z: 134 },
  { x: 150, z: 154 },
  { x: 151, z: 174 },
  { x: 157, z: 199 },
  { x: 173, z: 213 },
  { x: 200, z: 216 },
  { x: 227, z: 214 },
  { x: 244, z: 201 },
  { x: 249, z: 176 },
  { x: 249, z: 140 },
  { x: 247.5, z: 114 },
  { x: 242.5, z: 101.5 },
  { x: 230.5, z: 96.5 },
  { x: 218.5, z: 101.5 },
  { x: 213.5, z: 114 },
  { x: 214, z: 140 },
  { x: 213.5, z: 160 },
  { x: 210, z: 171.5 },
  { x: 200.75, z: 176 },
  { x: 191.5, z: 171.5 },
  { x: 188, z: 160 },
  { x: 188, z: 132 },
  { x: 185, z: 113 },
  { x: 175, z: 101.5 },
  { x: 162, z: 96.5 },
  { x: 153, z: 101 },
  { x: 150, z: 114 },
];
/**
 * How high Ridge Run's road is (meters), by how far round it is (a share of a lap).
 * Flat round the start and its grid, then the rises and falls.
 */
const RIDGE_HILLS: Array<[number, number]> = [
  [0, 0],
  [0.06, 0],
  [0.2, 6],
  [0.29, 7],
  [0.37, 3.5],
  [0.45, 5.5],
  [0.55, 0.5],
  [0.62, 3],
  [0.72, 7.5],
  [0.8, 4],
  [0.88, 0],
  [1, 0],
];

const heading = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.z - a.z);

/** Height along a profile at a share `f` of the lap, eased between its points. */
function profileAt(profile: Array<[number, number]>, f: number): number {
  for (let i = 0; i + 1 < profile.length; i++) {
    const [f0, h0] = profile[i]!;
    const [f1, h1] = profile[i + 1]!;
    if (f >= f0 && f <= f1) {
      const t = (f - f0) / (f1 - f0);
      return h0 + (h1 - h0) * (0.5 - Math.cos(t * Math.PI) / 2);
    }
  }
  return 0;
}

function build(
  id: TrackId,
  name: string,
  surface: RaceTrack['surface'],
  width: number,
  laps: number,
  entry: number,
  path: Point[],
  rivals: Rival[],
  hills: Array<[number, number]> = [],
): RaceTrack {
  const line = resample(path);
  const length = line.length * STEP;
  const gridLane = Math.min(3, width / 4);
  const track: RaceTrack = {
    id,
    name,
    surface,
    width,
    laps,
    line,
    length,
    grid: [],
    checkpoints: [length / 4, length / 2, (3 * length) / 4],
    rivals,
    bales: [],
    heights: line.map((_, i) => (hills.length ? profileAt(hills, i / line.length) : 0)),
    gridLane,
    entry,
    prizes: prizesFor(entry),
  };
  // The grid: rows every 7 m behind the line, two abreast.
  for (let k = 0; k < GRID_SLOTS; k++) {
    const p = trackPoint(track, gridAlong(k), k % 2 ? gridLane : -gridLane);
    track.grid.push(p);
  }
  if (surface === 'dirt') {
    // A bale on the outside of each sharp bend.
    let lastAt = -Infinity;
    for (let s = 0; s < length; s += 2) {
      const before = trackPoint(track, s - 4, 0).rotY;
      const after = trackPoint(track, s + 4, 0).rotY;
      const bend = Math.atan2(Math.sin(after - before), Math.cos(after - before));
      if (Math.abs(bend) > 0.5 && s - lastAt > 9) {
        // Outside the bend: away from the way it turns (left is +).
        const out = bend > 0 ? -1 : 1;
        const p = trackPoint(track, s, out * (width / 2 + 1.4));
        track.bales.push({ x: p.x, z: p.z, r: 0.7 });
        lastAt = s;
      }
    }
  }
  return track;
}

/*
 * Rivals: enough to fill the grid behind one player, each keeping to its own lane, two
 * meters from the next, so they never drive through each other.
 */
export const TRACKS: Record<TrackId, RaceTrack> = {
  oval: build('oval', 'The Oval', 'asphalt', 13, 4, 20, ovalPath(), [
    { name: 'Turbo Tabby', model: 'roadster', color: '#e8414b', speed: 21, lane: 4 },
    { name: 'Mama Moose', model: 'pickup', color: '#2fae64', speed: 19, lane: -4 },
    { name: 'Zippy Zed', model: 'sedan', color: '#7b4bd1', speed: 20, lane: 0 },
    { name: 'Hot Rod Hank', model: 'roadster', color: '#ff9f1a', speed: 20.5, lane: 2 },
    { name: 'Penny Pedal', model: 'bubble', color: '#ff6fb5', speed: 19.5, lane: -2 },
  ]),
  dirt: build('dirt', 'Mud Run', 'dirt', 10, 3, 30, smooth(DIRT_POINTS), [
    { name: 'Dusty', model: 'pickup', color: '#9a5530', speed: 16, lane: 3 },
    { name: 'Gravel Gus', model: 'bubble', color: '#ffc83d', speed: 15.5, lane: -3 },
    { name: 'Rally Roo', model: 'roadster', color: '#3cc6c0', speed: 17, lane: 1 },
    { name: 'Mudflap Molly', model: 'sedan', color: '#5b8c3a', speed: 16.5, lane: -1 },
  ]),
  ridge: build(
    'ridge',
    'Ridge Run',
    'asphalt',
    13,
    2,
    40,
    smooth(RIDGE_POINTS),
    [
      { name: 'Peak Pete', model: 'roadster', color: '#e8414b', speed: 20.5, lane: 4 },
      { name: 'Switchback Sal', model: 'sedan', color: '#4b8bff', speed: 19.5, lane: -4 },
      { name: 'Summit Sue', model: 'roadster', color: '#ffc83d', speed: 20, lane: 0 },
      { name: 'Boulder Bo', model: 'pickup', color: '#9a5530', speed: 19, lane: 2 },
      { name: 'Cliffside Kit', model: 'bubble', color: '#2ec4b6', speed: 19.5, lane: -2 },
    ],
    RIDGE_HILLS,
  ),
};

/**
 * Where each track's board of best times stands (turned to face `rotY`). The oval's is out
 * by the gate; the others stand in the lot, so their two posts are solid.
 */
export const RECORD_BOARDS: Record<TrackId, { x: number; z: number; rotY: number }> = {
  oval: { x: SPEEDWAY_GATE.minX + 1.5, z: SPEEDWAY_GATE.minZ - 1.7, rotY: 0 },
  dirt: { x: 118, z: 172, rotY: Math.PI },
  ridge: { x: 140.5, z: 140, rotY: -Math.PI / 2 },
};
/** A board's posts stand this far either side of its middle. */
export const BOARD_POST_SPREAD = 2.2;
export const BOARD_POSTS: Circle[] = (TRACK_IDS.filter((t) => t !== 'oval') as TrackId[]).flatMap(
  (t) => {
    const b = RECORD_BOARDS[t];
    return [-1, 1].map((s) => ({
      x: b.x + Math.cos(b.rotY) * s * BOARD_POST_SPREAD,
      z: b.z - Math.sin(b.rotY) * s * BOARD_POST_SPREAD,
      r: 0.3,
    }));
  },
);

/** How high a track's road is `along` it (wrapping round). */
export function trackHeight(track: RaceTrack, along: number): number {
  const n = track.line.length;
  const f = (((along / STEP) % n) + n) % n;
  const i = Math.floor(f);
  const k = f - i;
  return track.heights[i]! * (1 - k) + track.heights[(i + 1) % n]! * k;
}

/** The road is at full height this far past its edge; the bank then eases down over BANK. */
const SHOULDER = 1.2;
const BANK = 10;
/** The tracks with hills, and the box round each that its banks stay inside. */
const HILLY = TRACK_IDS.map((id) => TRACKS[id]).filter((t) => t.heights.some((h) => h > 0));
const HILL_BOXES = HILLY.map((t) => {
  const reach = t.width / 2 + SHOULDER + BANK;
  return {
    track: t,
    minX: Math.min(...t.line.map((p) => p.x)) - reach,
    maxX: Math.max(...t.line.map((p) => p.x)) + reach,
    minZ: Math.min(...t.line.map((p) => p.z)) - reach,
    maxZ: Math.max(...t.line.map((p) => p.z)) + reach,
  };
});

/**
 * How high the ground is here: 0 on the flat, the road's height on a hilly track and its
 * shoulders, banking smoothly down to the flat beyond them.
 *
 * The height is the road's nearby heights averaged, the nearest counting most (so on a
 * slope you're at the slope's height where you are, and where two stretches meet the
 * ground runs smoothly from one to the other), eased down by how far the road is.
 */
export function terrainHeight(x: number, z: number): number {
  let best = 0;
  for (const box of HILL_BOXES) {
    if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue;
    const t = box.track;
    const inner = t.width / 2 + SHOULDER;
    const reach2 = (inner + BANK) ** 2;
    let sum = 0;
    let weights = 0;
    let nearD2 = Infinity;
    for (let i = 0; i < t.line.length; i++) {
      const p = t.line[i]!;
      const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d2 >= reach2) continue;
      if (d2 < nearD2) nearD2 = d2;
      const w = Math.exp(-d2 / SPREAD2);
      sum += w * t.heights[i]!;
      weights += w;
    }
    if (weights === 0) continue;
    const d = Math.sqrt(nearD2);
    const bank = d <= inner ? 1 : 1 - smoothstep((d - inner) / BANK);
    best = Math.max(best, (sum / weights) * bank);
  }
  return best;
}
/** How widely the road's heights are averaged (meters, squared). */
const SPREAD2 = 16;

const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** A point `along` the track (wrapping round), `across` from its center line (+: left), and the way it runs there. */
export function trackPoint(
  track: RaceTrack,
  along: number,
  across: number,
): { x: number; z: number; rotY: number } {
  const n = track.line.length;
  const f = (((along / STEP) % n) + n) % n;
  const i = Math.floor(f);
  const a = track.line[i]!;
  const b = track.line[(i + 1) % n]!;
  const k = f - i;
  const rotY = heading(a, b);
  // Left of something heading (sin r, cos r) is (cos r, -sin r).
  return {
    x: a.x + (b.x - a.x) * k + Math.cos(rotY) * across,
    z: a.z + (b.z - a.z) * k - Math.sin(rotY) * across,
    rotY,
  };
}

/** Where a point is relative to the track: how far round, and how far off the center line. */
export function locateOnTrack(
  track: RaceTrack,
  x: number,
  z: number,
): { along: number; off: number } {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < track.line.length; i++) {
    const p = track.line[i]!;
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { along: best * STEP, off: Math.sqrt(bestD) };
}

/**
 * The speedway's paved roads, kept off the tracks so nobody mid-race mistakes one for the
 * course: from the west gate straight onto the Oval's home straight; and from the north
 * gate (Speedway Drive) along the top of the grounds, round the Mud Run's board, and down
 * the gap between Mud Run and Ridge Run, with a short entry onto each by its start line.
 * Each is a line through its corners, rounded off (see roadLine); `flare`: it starts this
 * wide (Speedway Drive's width, at the gate) and narrows over its first stretch.
 * `entry`: a way onto a track (painted as one), where the rest have a curb along them.
 */
export interface SpeedwayRoute {
  points: Array<{ x: number; z: number }>;
  width: number;
  flare?: number;
  entry?: TrackId;
}
export const SPEEDWAY_ROUTES: SpeedwayRoute[] = [
  {
    points: [
      { x: SPEEDWAY_GATE.maxX, z: 110 },
      { x: 61, z: 110 },
    ],
    width: 10,
    entry: 'oval',
  },
  {
    points: [
      { x: SPEEDWAY.minX - 2, z: 185 },
      { x: 126, z: 185 },
      { x: 126, z: 170 },
      { x: 137.2, z: 170 },
      { x: 137.2, z: 118 },
    ],
    width: 5.6,
    flare: 10,
  },
  {
    points: [
      { x: 137.2, z: 121 },
      { x: 128, z: 121 },
    ],
    width: 6,
    entry: 'dirt',
  },
  {
    points: [
      { x: 137.2, z: 126 },
      { x: 150, z: 126 },
    ],
    width: 6,
    entry: 'ridge',
  },
];
/** How round a road's corners are (m), and how long its flare takes to narrow. */
export const ROAD_CORNER = 5;
const FLARE_LENGTH = 14;

/** A route's center line with its corners rounded off, in points about a meter apart. */
export function roadLine(route: SpeedwayRoute): Array<{ x: number; z: number }> {
  const pts = route.points;
  const out: Array<{ x: number; z: number }> = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, c, n] = [pts[i - 1]!, pts[i]!, pts[i + 1]!];
    const lin = Math.hypot(c.x - p.x, c.z - p.z);
    const lout = Math.hypot(n.x - c.x, n.z - c.z);
    const din = { x: (c.x - p.x) / lin, z: (c.z - p.z) / lin };
    const dout = { x: (n.x - c.x) / lout, z: (n.z - c.z) / lout };
    const turn = Math.acos(Math.max(-1, Math.min(1, din.x * dout.x + din.z * dout.z)));
    // Cut the corner back this far either side, and join the two ends with an arc.
    const cut = Math.min(ROAD_CORNER * Math.tan(turn / 2), lin / 2, lout / 2);
    const s = { x: c.x - din.x * cut, z: c.z - din.z * cut };
    const e = { x: c.x + dout.x * cut, z: c.z + dout.z * cut };
    const steps = Math.max(2, Math.ceil(turn * ROAD_CORNER));
    // A quadratic curve through the corner: smooth, and as round as an arc for a right angle.
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      out.push({
        x: (1 - t) ** 2 * s.x + 2 * (1 - t) * t * c.x + t * t * e.x,
        z: (1 - t) ** 2 * s.z + 2 * (1 - t) * t * c.z + t * t * e.z,
      });
    }
  }
  out.push(pts.at(-1)!);
  // Fill in the straights, a meter or so apart.
  const dense: Array<{ x: number; z: number }> = [out[0]!];
  for (let i = 1; i < out.length; i++) {
    const [a, b] = [out[i - 1]!, out[i]!];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let k = 1; k <= n; k++)
      dense.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return dense;
}

/** How wide a route is `d` meters along it. */
export function roadWidth(route: SpeedwayRoute, d: number): number {
  if (!route.flare || d >= FLARE_LENGTH) return route.width;
  const t = d / FLARE_LENGTH;
  const ease = t * t * (3 - 2 * t);
  return route.flare + (route.width - route.flare) * ease;
}

/** The roads as short straight pieces (for what's on them, and drawing the map). */
export const SPEEDWAY_ROADS: ReadonlyArray<{
  a: { x: number; z: number };
  b: { x: number; z: number };
  width: number;
  entry?: TrackId;
}> = SPEEDWAY_ROUTES.flatMap((route) => {
  const line = roadLine(route);
  let d = 0;
  return line.slice(1).map((b, i) => {
    const a = line[i]!;
    const width = Math.max(
      roadWidth(route, d),
      roadWidth(route, d + Math.hypot(b.x - a.x, b.z - a.z)),
    );
    d += Math.hypot(b.x - a.x, b.z - a.z);
    return { a, b, width, ...(route.entry && { entry: route.entry }) };
  });
});

/** Whether a point is on one of the speedway's roads. */
export function onSpeedwayRoad(x: number, z: number): boolean {
  return SPEEDWAY_ROADS.some(({ a, b, width }) => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) <= width / 2;
  });
}

/** What's underfoot (or under the wheels) here. */
export type Surface = 'road' | 'asphalt' | 'dirt' | 'grass';
export function surfaceAt(x: number, z: number): Surface {
  if (x < SPEEDWAY.minX || x > SPEEDWAY.maxX || z < SPEEDWAY.minZ || z > SPEEDWAY.maxZ)
    return 'road';
  for (const t of TRACK_IDS) {
    const track = TRACKS[t];
    if (locateOnTrack(track, x, z).off <= track.width / 2) return track.surface;
  }
  return onSpeedwayRoad(x, z) ? 'road' : 'grass';
}
/** How fast a car can go on each surface, as a share of its top speed. */
export const SURFACE_PACE: Record<Surface, number> = {
  road: 1,
  asphalt: 1,
  dirt: 0.8,
  grass: 0.45,
};

/** How fast rivals get going off the line (m/s²), at a pace of 1. */
const RIVAL_ACCEL = 7;

/** Boosting: this many times a car's top speed. */
export const BOOST = 1.3;

/** Hugging the insides, how much of a track's length a good driver really covers. */
const RACING_LINE: Record<TrackId, number> = { oval: 0.95, dirt: 0.9, ridge: 0.95 };

/** About how long a race takes in a car driven well, on boost all the way (seconds). */
export function goodRace(track: RaceTrack, car: { maxSpeed: number; accel: number }): number {
  const v = car.maxSpeed * BOOST * SURFACE_PACE[track.surface];
  return (track.laps * track.length * RACING_LINE[track.id] + 5) / v + v / (2 * car.accel);
}

/**
 * How hard the rivals push in a race, as a multiple of their speeds: set so the fastest of
 * them gets home just after this car would, driven well and boosting all the way, with the
 * others strung out behind. A good race wins; a scrappy one's in among them. A race in a
 * Bubble is as close as one in a tuned-up Roadster.
 */
export const RIVAL_MARGIN = 1.04;
export function racePace(track: RaceTrack, car: { maxSpeed: number; accel: number }): number {
  const lead = Math.max(...track.rivals.map((r) => r.speed)) * SURFACE_PACE[track.surface];
  // From the second row. (rivalDistance's sum the other way about: the pace for a time.)
  const far = track.laps * track.length - gridAlong(2);
  const seconds = goodRace(track, car) * RIVAL_MARGIN;
  return Math.max(0.6, far / (lead * (seconds - lead / (2 * RIVAL_ACCEL))));
}

/** How far a rival has driven since the green light, `seconds` after it. */
export function rivalDistance(track: RaceTrack, rival: Rival, seconds: number, pace = 1): number {
  const v = rival.speed * pace * SURFACE_PACE[track.surface];
  if (seconds <= 0) return 0;
  const accel = RIVAL_ACCEL * pace;
  const tAccel = v / accel;
  return seconds < tAccel
    ? 0.5 * accel * seconds * seconds
    : 0.5 * accel * tAccel * tAccel + v * (seconds - tAccel);
}

/** How far round a rival from grid slot `slot` is (negative: still behind the line). */
export function rivalProgress(
  track: RaceTrack,
  rival: Rival,
  slot: number,
  seconds: number,
  pace = 1,
): number {
  return gridAlong(slot) + rivalDistance(track, rival, seconds, pace);
}

/** Where a rival starting from grid slot `slot` is, `seconds` after the green light. */
export function rivalPose(
  track: RaceTrack,
  rival: Rival,
  slot: number,
  seconds: number,
  pace = 1,
): { x: number; z: number; rotY: number; speed: number } {
  const start = gridAlong(slot);
  const lane = slot % 2 ? track.gridLane : -track.gridLane;
  const d = rivalDistance(track, rival, seconds, pace);
  // Ease from the grid slot's lane into its racing lane over the first 30 m.
  const k = Math.min(1, d / 30);
  const p = trackPoint(track, start + d, lane + (rival.lane - lane) * k);
  const v = rival.speed * pace * SURFACE_PACE[track.surface];
  return { ...p, speed: seconds <= 0 ? 0 : Math.min(v, RIVAL_ACCEL * pace * seconds) };
}

/** When a rival from grid slot `slot` crosses the line for the last time (seconds after the start). */
export function rivalFinish(track: RaceTrack, rival: Rival, slot: number, pace = 1): number {
  const start = gridAlong(slot);
  const target = track.laps * track.length - start;
  let lo = 0;
  let hi = 3600;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (rivalDistance(track, rival, mid, pace) < target) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Up to this many players race at once; rivals fill the rest of the grid. */
export const MAX_RACERS = 6;
/** How long the grid stays open for others to join after the first car pulls up (ms). */
export const RACE_GATHER_MS = 8000;
/** The countdown: 3, 2, 1, go (ms). */
export const RACE_COUNTDOWN_MS = 3000;
/** After the first finisher, the others have this long to finish (ms). */
export const RACE_FINISH_GRACE_MS = 45000;
/** How close to a track's start line a car must be to join a race there. */
export const RACE_JOIN_RANGE = 22;
/** How close to a checkpoint (along the track) a car must pass to count. */
export const CHECKPOINT_REACH = 7;

/**
 * Places to watch the races from. By the oval, two banks of bleachers outside the west
 * fence, either side of the gate, with a walkway along the front of each and on to the
 * gate. By the dirt track and Ridge Run, grassy banks cut into terraces with log benches,
 * inside the fence (the speedway's open ground is walkable). Each row is a step up from
 * the one in front; walk up them and sit anywhere.
 */
export interface Grandstand {
  id: string;
  /** The track it looks over (Chip Downs' is the horse track's, out the casino's back door). */
  track: TrackId | 'downs';
  /** Which way it looks: east (the rows step back west) or south (they step back north). */
  faces: 'east' | 'south';
  /** Where it runs along its front: a z range facing east, an x range facing south. */
  from: number;
  to: number;
  /** Its front edge: an x facing east, a z facing south. */
  front: number;
  rows: number;
  style: 'bleachers' | 'bank';
}
/** How deep a row of bleachers is, and how much higher than the one in front. */
export const STAND_RUN = 1;
export const STAND_RISE = 0.55;
/** A grassy bank's terraces: wider and lower, like steps cut in a hillside. */
export const BANK_RUN = 1.4;
export const BANK_RISE = 0.45;
const STAND_FRONT = SPEEDWAY.minX - 2.2;
/** The walkway between the front row and the tire wall. */
const STAND_WALKWAY = 1;
export const GRANDSTANDS: Grandstand[] = [
  {
    id: 'north',
    track: 'oval',
    faces: 'east',
    from: 120,
    to: 160,
    front: STAND_FRONT,
    rows: 5,
    style: 'bleachers',
  },
  {
    id: 'south',
    track: 'oval',
    faces: 'east',
    from: 86,
    to: 100,
    front: STAND_FRONT,
    rows: 5,
    style: 'bleachers',
  },
  // North of the dirt track, looking down over all of it (west of its board of best times).
  {
    id: 'dirt',
    track: 'dirt',
    faces: 'south',
    from: 89,
    to: 113,
    front: 173,
    rows: 4,
    style: 'bank',
  },
  // West of Ridge Run's back straight, where it climbs into the hills.
  {
    id: 'ridge',
    track: 'ridge',
    faces: 'east',
    from: 176,
    to: 206,
    front: 137,
    rows: 4,
    style: 'bank',
  },
  // Chip Downs, the horse track: its grandstand along the home straight.
  DOWNS_STAND,
];

/** How deep a stand's rows are, and how much each climbs. */
export function standStep(s: Grandstand): { run: number; rise: number } {
  return s.style === 'bank'
    ? { run: BANK_RUN, rise: BANK_RISE }
    : { run: STAND_RUN, rise: STAND_RISE };
}

/** A point in a stand's own terms: how far along its front, and how far back from it. */
export function standLocal(s: Grandstand, x: number, z: number): { along: number; back: number } {
  return s.faces === 'east' ? { along: z, back: s.front - x } : { along: x, back: z - s.front };
}

/** A stand's own terms back to the world. */
export function standWorld(s: Grandstand, along: number, back: number): { x: number; z: number } {
  return s.faces === 'east' ? { x: s.front - back, z: along } : { x: along, z: s.front + back };
}

/** Which row of a stand a point is on (0 the front), or -1 if it isn't on one. */
export function standRow(s: Grandstand, x: number, z: number): number {
  const { along, back } = standLocal(s, x, z);
  const { run } = standStep(s);
  if (along < s.from || along > s.to || back < 0 || back > s.rows * run) return -1;
  return Math.min(s.rows - 1, Math.floor(back / run));
}

/** How high the stands lift you here (0 off them); on a bank, above the ground under it. */
export function standHeight(x: number, z: number): number {
  for (const s of GRANDSTANDS) {
    const row = standRow(s, x, z);
    if (row >= 0) return (row + 1) * standStep(s).rise;
  }
  return 0;
}

/** A stand's footprint, as a rectangle. */
export function standRect(s: Grandstand): Rect {
  const a = standWorld(s, s.from, 0);
  const b = standWorld(s, s.to, s.rows * standStep(s).run);
  return {
    minX: Math.min(a.x, b.x),
    maxX: Math.max(a.x, b.x),
    minZ: Math.min(a.z, b.z),
    maxZ: Math.max(a.z, b.z),
  };
}

const OVAL_STANDS = GRANDSTANDS.filter((s) => s.track === 'oval');

/**
 * Where you can walk round the bleachers (outside the fence): on them, along their fronts,
 * and over to the gate. The banks are inside, where it's all walkable already.
 */
export const STAND_WALKS: Rect[] = [
  ...OVAL_STANDS.map((s) => ({
    ...standRect(s),
    minX: standRect(s).minX + 0.3,
    maxX: s.front + STAND_WALKWAY,
  })),
  // From the north stand's south end, and the south stand's north end, to the gate.
  { minX: 44, maxX: STAND_FRONT + STAND_WALKWAY, minZ: SPEEDWAY_GATE.maxZ - 0.5, maxZ: 120.5 },
  { minX: 48, maxX: STAND_FRONT + STAND_WALKWAY, minZ: 99.5, maxZ: SPEEDWAY_GATE.minZ + 0.5 },
];

/**
 * Boulders along the front of each bank, so a car driving round the speedway's open
 * ground can't drive up into the crowd.
 */
export const BANK_BOULDERS: Circle[] = GRANDSTANDS.filter((s) => s.style === 'bank').flatMap(
  (s) => {
    const n = Math.round((s.to - s.from + 2) / 1.7);
    return Array.from({ length: n + 1 }, (_, i) => ({
      ...standWorld(s, s.from - 1 + (i * (s.to - s.from + 2)) / n, -0.7),
      r: 0.75,
    }));
  },
);

/**
 * A place to sit every 1.3 m along each row, at its front edge, facing the track. The
 * seat's height is the row's top (and, on a bank, the ground under it); your feet rest on
 * the row in front. Bleachers have planks, banks have log benches.
 */
export const STAND_SEATS: LoungeSeat[] = GRANDSTANDS.flatMap((s) => {
  const seats: LoungeSeat[] = [];
  const { run, rise } = standStep(s);
  const across = Math.floor((s.to - s.from - 0.6) / 1.3);
  const first = s.from + (s.to - s.from - (across - 1) * 1.3) / 2;
  for (let row = 0; row < s.rows; row++)
    for (let k = 0; k < across; k++) {
      const at = standWorld(s, first + k * 1.3, row * run + 0.35);
      seats.push({
        id: `stand-${s.id}-${row + 1}-${k + 1}`,
        kind: s.style === 'bank' ? 'log' : 'bleacher',
        ...at,
        rotY: s.faces === 'east' ? Math.PI / 2 : Math.PI,
        height: terrainHeight(at.x, at.z) + (row + 1) * rise,
      });
    }
  return seats;
});
