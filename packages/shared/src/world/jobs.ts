/**
 * Jobs: work a shift for cash. Pick one at the job board beside the casino's
 * front doors, switch to another or quit any time there.
 *
 * The first job is valet: guests pull up at the curb by the valet stand, you
 * park their car in a bay in the valet lot (west of the food court), and when
 * a guest wants theirs back you bring it round to the curb. Each car pays a
 * flat fee, plus a tip that shrinks the longer the guest waits and with every
 * dent you put in their car.
 */
import type { CarModelId } from './cars';
import { ROAD, VALET_LOT, VALET_STAND } from './layout';

export const JOB_IDS = ['valet'] as const;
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

export const JOBS: Record<JobId, JobInfo> = {
  valet: {
    id: 'valet',
    name: 'Valet',
    emoji: '🅿️',
    blurb: 'Park guests’ cars in the valet lot, and bring them back when they leave.',
    pay: '12–15 cash a car, plus tips for speed (dents cost you)',
  },
};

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

/** Where guests' cars pull up: the near curb either side of the valet stand, facing west. */
export const VALET_CURBS: Array<{ x: number; z: number; rotY: number }> = [
  { x: VALET_STAND.x + 3.4, z: ROAD.minZ + 1.3, rotY: -Math.PI / 2 },
  { x: VALET_STAND.x - 3.4, z: ROAD.minZ + 1.3, rotY: -Math.PI / 2 },
];

/** The stretch of curb that counts as "at the valet stand" when bringing a car back. */
export const VALET_CURB_ZONE = {
  minX: VALET_STAND.x - 10,
  maxX: VALET_STAND.x + 10,
  minZ: ROAD.minZ,
  maxZ: ROAD.minZ + 2.8,
};

/** Pointing roughly along this axis (either way round), within about 20°. */
const along = (rotY: number, axis: 'x' | 'z') =>
  Math.abs(axis === 'z' ? Math.sin(rotY) : Math.cos(rotY)) < 0.35;

/** The bay a car is parked in (straight, and well inside the lines), if any. */
export function bayAt(pose: { x: number; z: number; rotY: number }): ValetBay | undefined {
  if (!along(pose.rotY, 'z')) return undefined;
  return VALET_BAYS.find((b) => Math.abs(pose.x - b.x) <= 0.9 && Math.abs(pose.z - b.z) <= 1.3);
}

/** A car pulled up at the valet curb, lined up with the road. */
export function atValetCurb(pose: { x: number; z: number; rotY: number }): boolean {
  const c = VALET_CURB_ZONE;
  return (
    along(pose.rotY, 'x') &&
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
export const VALET_PAR_MS = { park: 20_000, fetch: 30_000 } as const;
/** Each dent (a crash at speed) knocks this off the tip. */
export const VALET_DENT = 8;

export type ValetTaskKind = keyof typeof VALET_FEE;

/** The tip for a car: full while within par, a coin less every second after, less for dents. */
export function valetTip(kind: ValetTaskKind, tookMs: number, dents: number): number {
  const late = Math.max(0, Math.ceil((tookMs - VALET_PAR_MS[kind]) / 1000));
  return Math.max(0, VALET_MAX_TIP - late - dents * VALET_DENT);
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
  /** Cash earned, and cars handled, this shift. */
  earned: number;
  done: number;
  task: JobTask | null;
}

export interface JobTask {
  kind: ValetTaskKind;
  carId: string;
  model: CarModelId;
  color: string;
  /** A bay that's free for it (parking), or the bay it's in (fetching). */
  bay: number;
  /** How long ago the guest started waiting, when this was sent (ms). */
  waitedMs: number;
  dents: number;
}
