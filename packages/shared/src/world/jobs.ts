/**
 * Jobs: work a shift for cash. Pick one at the job board beside the casino's
 * front doors, switch to another or quit any time there.
 *
 * There are three: valet, mail carrier (see mail.ts) and mover (see moving.ts).
 *
 * Valet: Every so often a guest drives in off Main Street,
 * round the half-circle valet drive to the front doors, and waits by their
 * car: take their keys, and park it in a bay in the valet lot (west of the
 * food court). Every so often a guest comes out and waits at the valet
 * pick-up (its own stretch of curb across Main Street, west of the drive) for
 * theirs: fetch it from its bay and leave it there, and they drive off. The work is shared by every valet on shift: whoever takes the
 * keys (or gets in to fetch a car) does that car, and is paid for it: a flat
 * fee, plus a tip that shrinks the longer the guest waits and with every dent.
 */
import type { Avatar } from '../protocol/messages';
import type { CarModelId } from './cars';
import { ROAD, VALET_DRIVE, VALET_LOT } from './layout';
import type { MailRoundView } from './mail';
import type { MoveView } from './moving';

export const JOB_IDS = ['valet', 'mail', 'moving'] as const;
export type JobId = (typeof JOB_IDS)[number];

export interface JobInfo {
  id: JobId;
  name: string;
  emoji: string;
  /** What you do, in a line. */
  blurb: string;
  /** What it pays, in a line. */
  pay: string;
}

/** Where you sign on for each job: the board outside the casino, or the post office's. */
export const JOB_BOARDS: Record<JobId, { station: string; where: string }> = {
  valet: { station: 'job-board', where: 'the job board outside the casino' },
  mail: { station: 'post-board', where: 'the post office on Oak St' },
  moving: { station: 'post-board', where: 'the post office on Oak St' },
};

export const JOBS: Record<JobId, JobInfo> = {
  valet: {
    id: 'valet',
    name: 'Valet',
    emoji: '🅿️',
    blurb:
      'Take guests’ keys at the front doors and park their cars in the valet lot; bring them back when they leave.',
    pay: '12–15 cash a car, plus tips for speed (dents cost you) · 8 cars a shift',
  },
  mail: {
    id: 'mail',
    name: 'Mail Carrier',
    emoji: '📬',
    blurb:
      'Take the mail truck from the post office on Oak St and post a round of letters round town; your map pins the next one.',
    pay: '8 cash a letter, plus up to 30 for a round done fast · 8 letters a shift',
  },
  moving: {
    id: 'moving',
    name: 'Mover',
    emoji: '📦',
    blurb:
      'Drive the Paws Movers truck: load a family’s boxes and furniture at their old house and carry it all into their new one.',
    pay: '6 cash a piece, plus up to 40 for a move done fast (breakages cost you) · 3 moves a shift',
  },
};

/**
 * What a job puts you in while you work: these parts of the look are swapped
 * for the shift and put back after it. Everything else (species, fur, hair,
 * glasses) stays yours, so you still look like you in uniform.
 */
export type Uniform = Pick<Avatar, 'outfit' | 'top' | 'fit' | 'hat' | 'hatColor'>;

/**
 * A shift is this much work: so many cars parked or fetched, so many letters posted (two
 * rounds). Then it's over (a mail carrier brings the truck back first), and you rest a while
 * before you can sign on for that job again.
 */
export const SHIFT_WORK: Record<JobId, number> = { valet: 8, mail: 8, moving: 3 };
/** The break between shifts of the same job. */
export const SHIFT_REST_MS = 5 * 60_000;

export const JOB_UNIFORMS: Record<JobId, Uniform> = {
  // A red valet vest and a black cap.
  valet: { outfit: '#c0263a', top: 'vest', fit: 'slim', hat: 'cap', hatColor: '#1d1d2b' },
  // A blue mail carrier's polo and cap.
  mail: { outfit: '#3a6fd8', top: 'polo', fit: 'regular', hat: 'cap', hatColor: '#1f3f8a' },
  // Orange movers' overalls-ish polo and a brown cap.
  moving: { outfit: '#ff9f3a', top: 'polo', fit: 'baggy', hat: 'cap', hatColor: '#6b4a2f' },
};

/** How someone looks on a shift: their own look in the job's uniform (or just their look, off shift). */
export function wornLook(avatar: Avatar, job: JobId | null | undefined): Avatar {
  return job ? { ...avatar, ...JOB_UNIFORMS[job] } : avatar;
}

// ------------------------------------------------------------------ valet

/** A bay in the valet lot: where a parked car's middle goes, nose to the back of the lot. */
export interface ValetBay {
  /** Painted on the ground, 1 up. */
  number: number;
  x: number;
  z: number;
  rotY: number;
}

export const VALET_BAY_WIDTH = 3.2;
export const VALET_BAY_DEPTH = 6;
/** How many bays: room for a few valets at once, each with a few cars parked. */
export const VALET_BAY_COUNT = 9;

/** The bays side by side along the back of the lot. */
export const VALET_BAYS: ValetBay[] = [...Array(VALET_BAY_COUNT).keys()].map((i) => ({
  number: i + 1,
  x: (VALET_LOT.minX + VALET_LOT.maxX) / 2 + (i - (VALET_BAY_COUNT - 1) / 2) * VALET_BAY_WIDTH,
  z: VALET_LOT.minZ + 0.5 + VALET_BAY_DEPTH / 2,
  rotY: Math.PI,
}));

interface Pose {
  x: number;
  z: number;
  rotY: number;
}

/** How far across the drive's curb is from its middle, at `x` (0 past the ends). */
export function valetDriveDepth(x: number): number {
  const u = (x - VALET_DRIVE.x) / VALET_DRIVE.rx;
  return Math.abs(u) >= 1 ? 0 : VALET_DRIVE.rz * Math.sqrt(1 - u * u);
}

/** Where guests stop at the doors: along the top of the drive, heading east (+x). */
export const VALET_CURBS: Pose[] = [3.4, -3.4].map((x) => ({
  x,
  z: VALET_DRIVE.z - VALET_DRIVE.rz + 1.45,
  // Pointing west, the way traffic on the casino's side of Main Street goes (toward the lot).
  rotY: -Math.PI / 2,
}));

/** The stretch of the drive in front of the doors, where guests pull in. */
export const VALET_CURB_ZONE = {
  minX: VALET_DRIVE.x - 8,
  maxX: VALET_DRIVE.x + 8,
  minZ: VALET_DRIVE.z - VALET_DRIVE.rz + 0.4,
  maxZ: ROAD.minZ + 0.5,
};

/**
 * The valet pick-up: where a fetched car is left for its guest. Its own marked stretch of
 * curb across Main Street from the casino, west of the drive. A valet bringing a car round
 * from the lot comes out heading east, in the far lane (traffic keeps right): they pull
 * straight in, facing east with the traffic, no turning round or backing in. Well away
 * from the doors where guests pull in to be valeted. Room for two.
 */
export const VALET_PICKUP = {
  minX: -27.2,
  maxX: VALET_DRIVE.x - VALET_DRIVE.rx - 0.8,
  minZ: ROAD.maxZ - 3.2,
  maxZ: ROAD.maxZ + 0.3,
};

/** Where a guest waits for their car: on the far sidewalk beside the pick-up. */
export const VALET_WAIT_SPOT = {
  x: (VALET_PICKUP.minX + VALET_PICKUP.maxX) / 2 + 2,
  z: ROAD.maxZ + 1.6,
};

/** Main Street's near lane (clear of cars parked at the curb), where guests drive in and away. */
const LANE_Z = ROAD.minZ + 3.4;
/** Its far lane, heading east: where guests drive off from the pick-up. */
const FAR_LANE_Z = ROAD.maxZ - 3.4;

/**
 * A guest's way in: west along Main Street in the casino-side lane (the right-hand side,
 * heading toward the valet lot), into the drive's east mouth and round to a curb spot.
 */
export function arrivalRoute(curb: Pose): Pose[] {
  return withHeadings([
    { x: 70, z: LANE_Z },
    { x: 24, z: LANE_Z },
    { x: 15, z: LANE_Z - 0.6 },
    { x: 9.5, z: curb.z + 1.4 },
    { x: curb.x + 2.5, z: curb.z },
    { x: curb.x, z: curb.z },
  ]);
}

/**
 * A guest's way out: across to the outside of the drive (clear of anyone stopped at the
 * doors), on round it out of the west mouth, and away west along Main Street, still in the
 * right-hand lane.
 */
export function departureRoute(from: Pose): Pose[] {
  // Left in the pick-up across Main Street: straight on east from there, with the traffic.
  if (from.z >= ROAD.maxZ - 4)
    return withHeadings([
      { x: from.x, z: from.z },
      { x: from.x + 8, z: FAR_LANE_Z },
      { x: 70, z: FAR_LANE_Z },
    ]);
  // Left at the curb on the casino's side of Main Street: straight on west from there.
  if (from.z >= ROAD.minZ - 0.5)
    return withHeadings([
      { x: from.x, z: from.z },
      { x: from.x - 8, z: LANE_Z },
      { x: -70, z: LANE_Z },
    ]);
  const out = { x: from.x - 2.5, z: VALET_CURBS[0]!.z + 2.3 };
  const round = { x: Math.min(out.x - 1, -10), z: out.z + 0.3 };
  const merge = { x: Math.min(round.x - 4, -16), z: LANE_Z - 1 };
  return withHeadings([
    { x: from.x, z: from.z },
    out,
    round,
    merge,
    { x: merge.x - 10, z: LANE_Z },
    { x: -70, z: LANE_Z },
  ]);
}

/** Point each step of a route the way it goes. */
function withHeadings(points: Array<{ x: number; z: number }>): Pose[] {
  return points.map((p, i) => {
    const a = points[Math.min(i, points.length - 2)]!;
    const b = points[Math.min(i + 1, points.length - 1)]!;
    return { ...p, rotY: Math.atan2(b.x - a.x, b.z - a.z) };
  });
}

/** Where along a route a car is after driving `distance` (and whether it's arrived). */
export function alongRoute(route: Pose[], distance: number): Pose & { done: boolean } {
  let left = distance;
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i]!;
    const b = route[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= len) {
      const t = len === 0 ? 1 : left / len;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, rotY: a.rotY, done: false };
    }
    left -= len;
  }
  return { ...route[route.length - 1]!, done: true };
}

/** How fast guests drive in and away (m/s). */
export const VALET_GUEST_SPEED = 9;

/** Pointing roughly along this axis (either way round), within about 20°. */
const along = (rotY: number, axis: 'x' | 'z') =>
  Math.abs(axis === 'z' ? Math.sin(rotY) : Math.cos(rotY)) < 0.35;

/** The bay a car is parked in (straight, and well inside the lines), if any. */
export function bayAt(pose: Pose): ValetBay | undefined {
  if (!along(pose.rotY, 'z')) return undefined;
  return VALET_BAYS.find((b) => Math.abs(pose.x - b.x) <= 0.9 && Math.abs(pose.z - b.z) <= 1.3);
}

/** A fetched car left in the valet pick-up for its guest, pointing east with the traffic. */
export function atValetPickup(pose: Pose): boolean {
  const c = VALET_PICKUP;
  return (
    Math.sin(pose.rotY) > 0.94 &&
    pose.x >= c.minX &&
    pose.x <= c.maxX &&
    pose.z >= c.minZ &&
    pose.z <= c.maxZ
  );
}

/** What a car pays before the tip. */
export const VALET_FEE = { park: 12, fetch: 15 } as const;
/** The biggest tip, while the guest isn't kept waiting longer than par. */
export const VALET_MAX_TIP = 25;
/** How long a guest waits happily (ms); after that the tip drops a coin a second. */
export const VALET_PAR_MS = { park: 30_000, fetch: 40_000 } as const;
/** Each dent (a crash at speed) knocks this off the tip. */
export const VALET_DENT = 8;

export type ValetTaskKind = keyof typeof VALET_FEE;

/** The tip for a car: full while within par, a coin less every second after, less for dents. */
export function valetTip(kind: ValetTaskKind, tookMs: number, dents: number): number {
  const late = Math.max(0, Math.ceil((tookMs - VALET_PAR_MS[kind]) / 1000));
  return Math.max(0, VALET_MAX_TIP - late - dents * VALET_DENT);
}

/**
 * How long until the next guest arrives, or asks for their car (ms): somewhere in a range,
 * sooner with more valets on shift (there's more work to share). `r` is a random 0–1.
 */
export function valetGap(kind: ValetTaskKind, valets: number, r: number): number {
  const [lo, hi] = kind === 'park' ? [12_000, 30_000] : [15_000, 40_000];
  return (lo + (hi - lo) * r) / Math.sqrt(Math.max(1, valets));
}

/** The cars guests arrive in. */
export const VALET_GUEST_CARS: Array<{ model: CarModelId; color: string }> = [
  { model: 'sedan', color: '#e8414b' },
  { model: 'bubble', color: '#6fd3ff' },
  { model: 'roadster', color: '#ffb000' },
  { model: 'pickup', color: '#2fae64' },
  { model: 'sedan', color: '#d8d4e6' },
  { model: 'bubble', color: '#ff9fc6' },
  { model: 'roadster', color: '#b58cff' },
  { model: 'pickup', color: '#ff8a3d' },
];

// ------------------------------------------------------------------ what the client sees

/** The job you're doing, as the server tells you. */
export interface JobView {
  job: JobId;
  /** Cash earned, and cars handled (or letters posted), this shift. */
  earned: number;
  done: number;
  /** How many make a shift (see SHIFT_WORK). */
  goal: number;
  /** A mail carrier whose bag is empty (or a mover done for the shift): bring the truck back. */
  returning?: boolean;
  /** A mail carrier's round. */
  mail?: MailRoundView;
  /** A mover's move. */
  moving?: MoveView;
  /** The truck that came with the job (mail carriers and movers). */
  truckId?: string;
}

/** A car that needs a valet, on the valet desk's list (every valet sees the same list). */
export interface ValetTask {
  kind: ValetTaskKind;
  carId: string;
  model: CarModelId;
  color: string;
  /** Parking: a bay that's free. Fetching: the bay it's in. */
  bay: number;
  /** How long the guest has been waiting, when this was sent (ms). */
  waitedMs: number;
  dents: number;
  /** The valet doing it (null: up for grabs). */
  valetId: string | null;
  valetName: string | null;
}

/** A guest beside their car (handing over the keys), or at the valet stand (waiting for it). */
export interface ValetGuestView {
  look: Avatar;
  /** In the driver's seat (driving in or away), beside their car at the doors, or at the stand. */
  where: 'driving' | 'car' | 'stand';
}
