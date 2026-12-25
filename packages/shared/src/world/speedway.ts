/**
 * Chip Speedway, past the east end of Oak Street: an asphalt oval, a twisty
 * dirt track, out east Ridge Run, a long road course over hills, and the
 * Pretzel, a figure-eight that crosses itself on a bridge, all inside one
 * fenced lot, with a pit lane by the gate.
 *
 * The lot is flat except round Ridge Run: its road climbs and drops along a
 * height profile, and the grass either side banks down to the flat
 * (terrainHeight), so cars, critters and the camera ride over the hills.
 *
 * Each track is a closed center line, resampled every half meter, so "how
 * far round" and "how far off the line" are quick to look up. Racing on a
 * track is fast; the dirt is a little slower, and the grass between is slow.
 *
 * How fast the rivals (the computer's racers) go is worked out here; how they drive is in
 * racers.ts.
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

export const TRACK_IDS = ['oval', 'dirt', 'ridge', 'pretzel'] as const;
export type TrackId = (typeof TRACK_IDS)[number];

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
export const gridAlong = (slot: number) => -(5 + 7 * Math.floor(slot / 2));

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

/**
 * The Pretzel: a figure-eight. From the start by its south-west corner, round the west loop,
 * up over the bridge, round the east loop, and back through under the bridge.
 */
const PRETZEL = { x: 92, z: 209.5, loop: 12.5, apart: 20 };
/** From the crossing to where each loop begins, and which way the road over the bridge runs. */
const PRETZEL_ARM = Math.sqrt(PRETZEL.apart ** 2 - PRETZEL.loop ** 2);
const PRETZEL_TURN = Math.asin(PRETZEL.loop / PRETZEL.apart);
const OVER = { x: Math.cos(PRETZEL_TURN), z: -Math.sin(PRETZEL_TURN) };
const UNDER = { x: -OVER.x, z: OVER.z };
/** The start line's this far past the crossing. */
const PRETZEL_START = 12.6;
const PRETZEL_LOOP = PRETZEL.loop * (Math.PI + 2 * PRETZEL_TURN);
/** How far round the bridge is, and a lap. */
const BRIDGE_AT = PRETZEL_ARM - PRETZEL_START + PRETZEL_LOOP + PRETZEL_ARM;
const PRETZEL_LAP = 4 * PRETZEL_ARM + 2 * PRETZEL_LOOP;
function pretzelPath(): Point[] {
  const { x, z, loop, apart } = PRETZEL;
  const pts: Point[] = [];
  const arm = (way: Point, from: number, to: number) => {
    for (let d = from; d < to; d += 0.5) pts.push({ x: x + way.x * d, z: z + way.z * d });
  };
  // A loop from `begin` (an angle about its middle), turning the way `way` says.
  const round = (side: -1 | 1, begin: number, way: -1 | 1) => {
    const sweep = Math.PI + 2 * PRETZEL_TURN;
    for (let i = 0; i < 120; i++) {
      const a = begin + (way * sweep * i) / 120;
      pts.push({ x: x + side * apart + loop * Math.cos(a), z: z + loop * Math.sin(a) });
    }
  };
  arm(UNDER, PRETZEL_START, PRETZEL_ARM);
  round(-1, PRETZEL_TURN - Math.PI / 2, -1);
  arm(OVER, -PRETZEL_ARM, PRETZEL_ARM);
  round(1, -PRETZEL_TURN - Math.PI / 2, 1);
  arm(UNDER, -PRETZEL_ARM, PRETZEL_START);
  return pts;
}

/** The Pretzel's bridge: how high its deck is, and how far it reaches either side of the crossing. */
export const BRIDGE = { x: PRETZEL.x, z: PRETZEL.z, way: OVER, height: 5, reach: 9 };
/** Up to it and down again, this far from its middle; and two bumps to take off from. */
const RAMP = 36;
const BUMP = { height: 0.9, long: 7 };
const PRETZEL_HILLS: Array<[number, number]> = (
  [
    [0, 0],
    ...[21, BRIDGE_AT + RAMP + 17].flatMap((at): Array<[number, number]> => [
      [at - BUMP.long, 0],
      [at, BUMP.height],
      [at + BUMP.long, 0],
    ]),
    [BRIDGE_AT - RAMP, 0],
    [BRIDGE_AT - BRIDGE.reach - 0.5, BRIDGE.height],
    [BRIDGE_AT + BRIDGE.reach + 0.5, BRIDGE.height],
    [BRIDGE_AT + RAMP, 0],
    [PRETZEL_LAP, 0],
  ] as Array<[number, number]>
)
  .sort((a, b) => a[0] - b[0])
  .map(([at, height]) => [at / PRETZEL_LAP, height]);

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
  pretzel: build(
    'pretzel',
    'The Pretzel',
    'asphalt',
    10,
    4,
    30,
    pretzelPath(),
    [
      { name: 'Twisty Tina', model: 'roadster', color: '#ff6fb5', speed: 20.5, lane: 4 },
      { name: 'Loopy Luca', model: 'bubble', color: '#ffc83d', speed: 19.5, lane: -4 },
      { name: 'Salty Sid', model: 'pickup', color: '#8a5a33', speed: 19, lane: 0 },
      { name: 'Knotty Nell', model: 'sedan', color: '#2ec4b6', speed: 20, lane: 2 },
      { name: 'Overpass Ollie', model: 'roadster', color: '#7b4bd1', speed: 19.8, lane: -2 },
    ],
    PRETZEL_HILLS,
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
  pretzel: { x: 92, z: 192.5, rotY: Math.PI },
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
/** The tracks with hills (the Pretzel's ground is its own: see rampHeight), and the box round each that its banks stay inside. */
const HILLY = [TRACKS.ridge];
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
  let best = rampHeight(x, z);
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
/** Where a point is from the bridge's middle: along the road over it, and across that road. */
function fromBridge(x: number, z: number): { along: number; across: number } {
  const dx = x - BRIDGE.x;
  const dz = z - BRIDGE.z;
  const { way } = BRIDGE;
  return { along: dx * way.x + dz * way.z, across: dx * way.z - dz * way.x };
}

/** The Pretzel's banks are steep, or there'd be no room for them. */
const RAMP_BANK = 4;
/**
 * The ground on the Pretzel: the ramps up to its bridge and the bumps, with steep grass banks.
 * Under the bridge it's flat: the ramps end in walls there, and the banks keep off that road.
 */
function rampHeight(x: number, z: number): number {
  const t = TRACKS.pretzel;
  const box = PRETZEL.apart + PRETZEL.loop + t.width + RAMP_BANK;
  if (Math.abs(x - PRETZEL.x) > box || Math.abs(z - PRETZEL.z) > box) return 0;
  const b = fromBridge(x, z);
  if (Math.abs(b.along) < BRIDGE.reach && Math.abs(b.across) < t.width) return 0;
  const inner = t.width / 2 + SHOULDER;
  let nearD2 = (inner + RAMP_BANK) ** 2;
  let near = -1;
  for (let i = 0; i < t.line.length; i++) {
    if (t.heights[i]! === 0) continue;
    const p = t.line[i]!;
    const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d2 < nearD2) [nearD2, near] = [d2, i];
  }
  if (near < 0) return 0;
  // Between the line's points, so the slope's smooth.
  const p = t.line[near]!;
  const q = t.line[(near + 1) % t.line.length]!;
  const on = ((x - p.x) * (q.x - p.x) + (z - p.z) * (q.z - p.z)) / STEP;
  const height = trackHeight(t, near * STEP + Math.max(-STEP, Math.min(STEP, on)));
  const d = Math.sqrt(nearD2);
  if (d <= inner) return height;
  const under = Math.abs((x - PRETZEL.x) * UNDER.z - (z - PRETZEL.z) * UNDER.x);
  const clear = Math.hypot(x - PRETZEL.x, z - PRETZEL.z) < PRETZEL_ARM + 4 ? under - inner : 9;
  return height * (1 - smoothstep((d - inner) / RAMP_BANK)) * smoothstep(clear / 2.5);
}

/** On the bridge's deck, seen from above (whether you're on it or under it). */
export function overBridge(x: number, z: number): boolean {
  const { along, across } = fromBridge(x, z);
  return Math.abs(along) <= BRIDGE.reach && Math.abs(across) <= TRACKS.pretzel.width / 2 + 1;
}

/** What's under something at height `y`: the bridge, if that's what it's on, or the ground. */
export function groundUnder(x: number, z: number, y: number): number {
  return y > BRIDGE.height - 2 && overBridge(x, z) ? BRIDGE.height : terrainHeight(x, z);
}

/**
 * Is there something in a car's way at the Pretzel's bridge? The parapets, if it's up on it;
 * the walls the ramps end in, if it's down below.
 */
export function bridgeStops(
  from: { x: number; z: number },
  to: { x: number; z: number; rotY: number },
  y: number,
  length: number,
): boolean {
  if (Math.hypot(to.x - BRIDGE.x, to.z - BRIDGE.z) > PRETZEL_ARM + 4) return false;
  if (y > BRIDGE.height - 2) {
    const was = Math.abs(fromBridge(from.x, from.z).across);
    const { along, across } = fromBridge(to.x, to.z);
    const edge = TRACKS.pretzel.width / 2 - 0.7;
    return Math.abs(along) < BRIDGE.reach + 4 && Math.abs(across) > edge && Math.abs(across) > was;
  }
  const half = length / 2 - 0.3;
  return [-half, half].some(
    (d) => terrainHeight(to.x + Math.sin(to.rotY) * d, to.z + Math.cos(to.rotY) * d) > y + 1.6,
  );
}
/**
 * A car's step, kept off the bridge's parapets and out of its walls: it slides along a
 * parapet, and stops at a wall.
 */
export function keepToBridge<P extends { x: number; z: number; rotY: number; speed: number }>(
  from: { x: number; z: number; rotY: number },
  to: P,
  y: number,
  length: number,
): P {
  if (!bridgeStops(from, to, y, length) || bridgeStops(from, from, y, length)) return to;
  if (y <= BRIDGE.height - 2) return { ...to, ...from, speed: 0 };
  const { way } = BRIDGE;
  const along = (to.x - from.x) * way.x + (to.z - from.z) * way.z;
  return { ...to, x: from.x + way.x * along, z: from.z + way.z * along, speed: to.speed * 0.97 };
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

/**
 * Where a point is relative to the track: how far round, and how far off the center line.
 * Where a track crosses itself, `rotY` (which way you're going) says which road you're on.
 */
export function locateOnTrack(
  track: RaceTrack,
  x: number,
  z: number,
  rotY?: number,
): { along: number; off: number } {
  let best = 0;
  let bestD = Infinity;
  const { length } = track.line;
  const crossing = rotY !== undefined && track.id === 'pretzel' && overBridge(x, z);
  for (let i = 0; i < length; i++) {
    const p = track.line[i]!;
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (crossing && d < bestD) {
      const q = track.line[(i + 1) % length]!;
      const along = Math.abs((q.x - p.x) * Math.sin(rotY) + (q.z - p.z) * Math.cos(rotY)) / STEP;
      if (along < 0.7) continue;
    }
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
  {
    points: [
      { x: PRETZEL.x - PRETZEL.apart, z: 185 },
      { x: PRETZEL.x - PRETZEL.apart, z: PRETZEL.z - PRETZEL.loop },
    ],
    width: 6,
    entry: 'pretzel',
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
export const RIVAL_ACCEL = 7;

/** Boosting: this many times a car's top speed. */
export const BOOST = 1.3;

/** Hugging the insides, how much of a track's length a good driver really covers. */
const RACING_LINE: Record<TrackId, number> = { oval: 0.95, dirt: 0.88, ridge: 0.95, pretzel: 0.95 };

/** About how long a race takes in a car driven well, on boost all the way (seconds). */
export function goodRace(track: RaceTrack, car: { maxSpeed: number; accel: number }): number {
  const v = car.maxSpeed * BOOST * SURFACE_PACE[track.surface];
  return (track.laps * track.length * RACING_LINE[track.id] + 5) / v + v / (2 * car.accel);
}

/** The share of a race the rivals lose to each other's traffic, and their own mistakes. */
const TRAFFIC: Record<TrackId, number> = { oval: 0.07, dirt: 0.11, ridge: 0.035, pretzel: 0.07 };

/**
 * How hard the rivals push in a race, as a multiple of their speeds. It's set once, at the
 * countdown, for the quickest car on the grid, and never changes after that: on a usual day the
 * first of them gets home just after that car would, driven well and boosting all the way. A
 * good race wins; a scrappy one's in among them. A race in a Bubble is as close as one in a
 * tuned-up Roadster.
 */
export const RIVAL_MARGIN = 1.015;
export function racePace(track: RaceTrack, car: { maxSpeed: number; accel: number }): number {
  const lead = Math.max(...track.rivals.map((r) => r.speed)) * SURFACE_PACE[track.surface];
  // From the second row, getting up to speed first.
  const far = track.laps * track.length - gridAlong(2);
  const seconds = (goodRace(track, car) * RIVAL_MARGIN) / (1 + TRAFFIC[track.id]);
  return Math.max(0.6, far / (lead * (seconds - lead / (2 * RIVAL_ACCEL))));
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
    to: 196,
    front: 137,
    rows: 4,
    style: 'bank',
  },
  // West of the Pretzel, outside the fence by the north gate.
  {
    id: 'pretzel',
    track: 'pretzel',
    faces: 'east',
    from: 197,
    to: 220,
    front: STAND_FRONT,
    rows: 4,
    style: 'bleachers',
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

const BLEACHERS = GRANDSTANDS.filter((s) => s.style === 'bleachers' && s.track !== 'downs');

/**
 * Where you can walk round the bleachers (outside the fence): on them, along their fronts,
 * and over to the gate. The banks are inside, where it's all walkable already.
 */
export const STAND_WALKS: Rect[] = [
  ...BLEACHERS.map((s) => ({
    ...standRect(s),
    minX: standRect(s).minX + 0.3,
    maxX: s.front + STAND_WALKWAY,
  })),
  // From the north stand's south end, and the south stand's north end, to the gate.
  { minX: 44, maxX: STAND_FRONT + STAND_WALKWAY, minZ: SPEEDWAY_GATE.maxZ - 0.5, maxZ: 120.5 },
  { minX: 48, maxX: STAND_FRONT + STAND_WALKWAY, minZ: 99.5, maxZ: SPEEDWAY_GATE.minZ + 0.5 },
  // From the end of Speedway Drive to the Pretzel's.
  { minX: 46, maxX: STAND_FRONT + STAND_WALKWAY, minZ: 194.5, maxZ: 197.5 },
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
