/**
 * Chip Speedway, past the east end of Oak Street: an asphalt oval and a
 * twisty dirt track side by side inside one fenced lot, with a pit lane by
 * the gate.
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
import type { Circle, Rect } from './layout';

interface Point {
  x: number;
  z: number;
}

/** The fenced lot the tracks are in. You can drive (slowly, on grass) anywhere inside. */
export const SPEEDWAY: Rect = { minX: 52, maxX: 136, minZ: 84, maxZ: 168 };
/** The gate from the end of Oak Street into the pit lane. */
export const SPEEDWAY_GATE: Rect = { minX: 44, maxX: 54, minZ: 104, maxZ: 116 };

export type TrackId = 'oval' | 'dirt';
export const TRACK_IDS: readonly TrackId[] = ['oval', 'dirt'];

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
  /** Cash to enter a race (back if you pull out before the countdown). */
  entry: number;
  /** Cash for finishing 1st, 2nd and 3rd, counting the computer's rivals too. */
  prizes: number[];
}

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
  const cx = 74;
  const r = 12;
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

const heading = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.z - a.z);

function build(
  id: TrackId,
  name: string,
  surface: RaceTrack['surface'],
  width: number,
  laps: number,
  entry: number,
  path: Point[],
  rivals: Rival[],
): RaceTrack {
  const line = resample(path);
  const length = line.length * STEP;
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
    entry,
    prizes: prizesFor(entry),
  };
  // The grid: rows every 7 m behind the line, two abreast.
  for (let k = 0; k < 6; k++) {
    const p = trackPoint(track, -(5 + 7 * Math.floor(k / 2)), k % 2 ? 2 : -2);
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

export const TRACKS: Record<TrackId, RaceTrack> = {
  oval: build('oval', 'The Oval', 'asphalt', 9, 4, 20, ovalPath(), [
    { name: 'Turbo Tabby', model: 'roadster', color: '#e8414b', speed: 21, lane: 2.2 },
    { name: 'Mama Moose', model: 'pickup', color: '#2fae64', speed: 17, lane: -2.2 },
    { name: 'Zippy Zed', model: 'sedan', color: '#7b4bd1', speed: 18.5, lane: 0 },
  ]),
  dirt: build('dirt', 'Mud Run', 'dirt', 8, 3, 30, smooth(DIRT_POINTS), [
    { name: 'Dusty', model: 'pickup', color: '#9a5530', speed: 15, lane: 1.6 },
    { name: 'Gravel Gus', model: 'bubble', color: '#ffc83d', speed: 13.5, lane: -1.6 },
    { name: 'Rally Roo', model: 'roadster', color: '#3cc6c0', speed: 17, lane: 0 },
  ]),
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

/** What's underfoot (or under the wheels) here. */
export type Surface = 'road' | 'asphalt' | 'dirt' | 'grass';
export function surfaceAt(x: number, z: number): Surface {
  if (x < SPEEDWAY.minX || x > SPEEDWAY.maxX || z < SPEEDWAY.minZ || z > SPEEDWAY.maxZ)
    return 'road';
  for (const t of TRACK_IDS) {
    const track = TRACKS[t];
    if (locateOnTrack(track, x, z).off <= track.width / 2) return track.surface;
  }
  return 'grass';
}
/** How fast a car can go on each surface, as a share of its top speed. */
export const SURFACE_PACE: Record<Surface, number> = {
  road: 1,
  asphalt: 1,
  dirt: 0.8,
  grass: 0.45,
};

/** How fast rivals get going off the line (m/s²). */
const RIVAL_ACCEL = 7;

/** How far a rival has driven since the green light, `seconds` after it. */
export function rivalDistance(track: RaceTrack, rival: Rival, seconds: number): number {
  const v = rival.speed * SURFACE_PACE[track.surface];
  if (seconds <= 0) return 0;
  const tAccel = v / RIVAL_ACCEL;
  return seconds < tAccel
    ? 0.5 * RIVAL_ACCEL * seconds * seconds
    : 0.5 * RIVAL_ACCEL * tAccel * tAccel + v * (seconds - tAccel);
}

/** How far round a rival from grid slot `slot` is (negative: still behind the line). */
export function rivalProgress(
  track: RaceTrack,
  rival: Rival,
  slot: number,
  seconds: number,
): number {
  return -(5 + 7 * Math.floor(slot / 2)) + rivalDistance(track, rival, seconds);
}

/** Where a rival starting from grid slot `slot` is, `seconds` after the green light. */
export function rivalPose(
  track: RaceTrack,
  rival: Rival,
  slot: number,
  seconds: number,
): { x: number; z: number; rotY: number; speed: number } {
  const start = -(5 + 7 * Math.floor(slot / 2));
  const lane = slot % 2 ? 2 : -2;
  const d = rivalDistance(track, rival, seconds);
  // Ease from the grid slot's lane into its racing lane over the first 30 m.
  const k = Math.min(1, d / 30);
  const p = trackPoint(track, start + d, lane + (rival.lane - lane) * k);
  const v = rival.speed * SURFACE_PACE[track.surface];
  return { ...p, speed: seconds <= 0 ? 0 : Math.min(v, RIVAL_ACCEL * seconds) };
}

/** When a rival from grid slot `slot` crosses the line for the last time (seconds after the start). */
export function rivalFinish(track: RaceTrack, rival: Rival, slot: number): number {
  const start = -(5 + 7 * Math.floor(slot / 2));
  const target = track.laps * track.length - start;
  let lo = 0;
  let hi = 3600;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (rivalDistance(track, rival, mid) < target) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Up to this many players race at once; rivals fill the rest of the grid. */
export const MAX_RACERS = 4;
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
