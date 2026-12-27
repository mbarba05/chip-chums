/**
 * Fun on the pier. The big wheel turns by the shared clock, so everyone (and the server) knows
 * where each cabin is: riders are just sat on a seat that moves. At the ring toss you aim,
 * and time how hard you throw; the server works out where each ring lands, the same for all.
 */
import { BIG_WHEEL, PIER_HEAD } from './layout';

type Point = { x: number; z: number };

// ---------------------------------------------------------------- the big wheel

export const WHEEL_FARE = 10;
export const WHEEL_CABINS = 12;
/** Once round (ms). */
export const WHEEL_TURN_MS = 90_000;
/** A cabin's floor hangs this far below where it's hung (m), and its bench is this high. */
export const CABIN_DROP = 3;
export const CABIN_BENCH = 0.5;
/** How high the hub is: at the bottom, cabins just clear the stand. */
export const WHEEL_HUB = BIG_WHEEL.r + CABIN_DROP + 0.65;
/** Where you get on, on the side facing the beach. */
export const WHEEL_GATE = { x: BIG_WHEEL.x + 3.3, z: BIG_WHEEL.z, reach: 2.2 };
/** Two to a cabin: this far either side of its middle (m). */
const APART = 0.65;

/** How far round the wheel is (radians). */
export const wheelTurn = (now: number): number =>
  ((now % WHEEL_TURN_MS) / WHEEL_TURN_MS) * Math.PI * 2;
/** Where a cabin's hung from: its height, and where along z. */
export function cabinAt(cabin: number, now: number): { y: number; z: number } {
  const a = (cabin / WHEEL_CABINS) * Math.PI * 2 + wheelTurn(now);
  return { y: WHEEL_HUB + Math.cos(a) * BIG_WHEEL.r, z: BIG_WHEEL.z + Math.sin(a) * BIG_WHEEL.r };
}

/** Seats on the wheel are perches like any other, by id. */
export const wheelSeatId = (cabin: number, side: 0 | 1): string => `wheel-${cabin}-${side}`;
export const onWheel = (seatId: string | null | undefined): boolean =>
  !!seatId?.startsWith('wheel-');

/** Where a seat on the wheel is now: `y` is its cabin's floor. Everyone faces the town. */
export function wheelSeat(
  seatId: string,
  now: number,
): { x: number; y: number; z: number; rotY: number } | null {
  const m = /^wheel-(\d+)-([01])$/.exec(seatId);
  if (!m || Number(m[1]) >= WHEEL_CABINS) return null;
  const { y, z } = cabinAt(Number(m[1]), now);
  return {
    x: BIG_WHEEL.x - 0.3,
    y: y - CABIN_DROP,
    z: z + (m[2] === '0' ? -APART : APART),
    rotY: Math.PI / 2,
  };
}

/** The free seat nearest the ground (beside somebody, if that's who's there), or null: wait. */
export function boardingSeat(now: number, taken: (seatId: string) => boolean): string | null {
  const bottom = WHEEL_HUB - BIG_WHEEL.r;
  // (As far up as the one after it is when a cabin's right at the bottom.)
  const reach = BIG_WHEEL.r * (1 - Math.cos((Math.PI * 2) / WHEEL_CABINS)) + 0.01;
  const low = Array.from({ length: WHEEL_CABINS }, (_, i) => ({
    i,
    up: cabinAt(i, now).y - bottom,
  }))
    .filter((c) => c.up <= reach)
    .sort((a, b) => a.up - b.up);
  for (const { i } of low)
    for (const side of [0, 1] as const)
      if (!taken(wheelSeatId(i, side))) return wheelSeatId(i, side);
  return null;
}

// ---------------------------------------------------------------- the ring toss

export const RING_FEE = 15;
export const RINGS = 5;
export const CASH_PER_POINT = 5;
/** The stall: its counter's front edge, looking at it along +z. */
export const RING_STALL = {
  x: PIER_HEAD.maxX - 5,
  front: PIER_HEAD.maxZ - 3.7,
  wide: 4.4,
  deep: 3.2,
};
export const RING_SPOT = { x: RING_STALL.x, z: RING_STALL.front - 1, reach: 1.8 };
/** No quicker than this between throws (ms); left this long, the round's over. */
export const RING_GAP_MS = 500;
export const RING_IDLE_MS = 40_000;
/** The power meter runs up (and back down) in this long (ms). */
export const RING_SWEEP_MS = 850;

export interface Bottle {
  /** Across the stall (m, + to your right), and how far back from the counter's front. */
  u: number;
  d: number;
  row: 0 | 1 | 2;
}
/** By row: how far back, how high its shelf is, what it's worth, and how true a throw must be. */
export const RING_ROWS = [
  { d: 0.8, y: 0.95, points: 1, near: 0.15 },
  { d: 1.5, y: 1.15, points: 2, near: 0.13 },
  { d: 2.25, y: 1.4, points: 5, near: 0.11 },
] as const;
/** Which bottle's the gold one: it stands somewhere different each round. */
export const GOLD = 9;
export const GOLD_SPOTS = [-1, -0.5, 0, 0.5, 1] as const;
export function ringBottles(gold: number): Bottle[] {
  return [
    ...[-1.2, -0.6, 0, 0.6, 1.2].map((u) => ({ u, d: RING_ROWS[0].d, row: 0 as const })),
    ...[-0.9, -0.3, 0.3, 0.9].map((u) => ({ u, d: RING_ROWS[1].d, row: 1 as const })),
    { u: gold, d: RING_ROWS[2].d, row: 2 },
  ];
}

/** Where a ring comes down: `aim` -1 (left) to 1, `power` 0 to 1. */
export const ringLands = (aim: number, power: number): { u: number; d: number } => ({
  u: aim * 1.7,
  d: 0.35 + power * 2.3,
});
/** How hard you'd have to throw to reach this far back. */
export const powerFor = (d: number): number => (d - 0.35) / 2.3;
/** The power meter, this long into holding it down (ms): up, down, and up again. */
export function meterAt(ms: number): number {
  const t = (ms / RING_SWEEP_MS) % 2;
  return t < 1 ? t : 2 - t;
}

/** Which bottle that rings, if any (not one with a ring on already). */
export function ringed(
  aim: number,
  power: number,
  gold: number,
  done: ReadonlySet<number>,
): number | null {
  const at = ringLands(aim, power);
  const i = ringBottles(gold).findIndex(
    (b, k) => !done.has(k) && Math.hypot(b.u - at.u, b.d - at.d) <= RING_ROWS[b.row].near,
  );
  return i < 0 ? null : i;
}
export const ringPoints = (bottle: number, gold: number): number =>
  RING_ROWS[ringBottles(gold)[bottle]!.row].points;

/** A round at the ring toss, as everyone sees it. */
export interface RingRoundView {
  playerId: string;
  gold: number;
  left: number;
  /** Bottles with a ring on. */
  done: number[];
  score: number;
}

export const atRingStall = (p: Point, slack = 0): boolean =>
  Math.hypot(p.x - RING_SPOT.x, p.z - RING_SPOT.z) <= RING_SPOT.reach + slack;
