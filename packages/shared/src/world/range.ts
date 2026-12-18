/**
 * Chip Range: pay at a lane, and for half a minute targets pop up downrange, near and far,
 * some sliding side to side. Click to shoot (30 shots). Rings score 10 / 5 / 2, doubled at
 * middle distance and tripled far out, and the round pays cash by its score.
 *
 * Every round's targets come from its seed (rangeTargets), so the server knows where each
 * one was and when, and checks every hit the client reports against that.
 */
import { RANGE_LANE_WIDTH } from './layout';

/** What a round costs, how long it lasts, and the shots you get. */
export const RANGE_FEE = 20;
export const RANGE_ROUND_MS = 30_000;
export const RANGE_AMMO = 30;
/** Score per cash paid out. */
export const RANGE_POINTS_PER_CASH = 5;
/** How far downrange targets stand (m from the firing line), and what each is worth. */
export const RANGE_DISTANCES = [10, 18, 27] as const;
const DISTANCE_BONUS = [1, 2, 3];
export const TARGET_RADIUS = 0.55;
/** How long a target takes to flip up or down (ms). */
export const TARGET_FLIP_MS = 160;

export interface RangeTarget {
  id: number;
  /** Across the lane from its middle (m, +x), at rest. */
  x: number;
  /** Which distance (an index into RANGE_DISTANCES). */
  far: number;
  /** When it's up (ms into the round). */
  upAt: number;
  downAt: number;
  /** Sliding side to side: how far either way (m), and how fast (radians a second). */
  swing: number;
  rate: number;
}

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

/** A round's targets, in the order they pop up. */
export function rangeTargets(seed: number): RangeTarget[] {
  const random = seeded(seed);
  const targets: RangeTarget[] = [];
  const room = RANGE_LANE_WIDTH / 2 - 1;
  for (let at = 900; at < RANGE_ROUND_MS - 1500; at += 700 + random() * 700) {
    const far = Math.floor(random() * RANGE_DISTANCES.length);
    const moving = random() < 0.35;
    const swing = moving ? 0.8 + random() * 1.2 : 0;
    const across = room - swing;
    targets.push({
      id: targets.length,
      x: (random() * 2 - 1) * across,
      far,
      upAt: Math.round(at),
      downAt: Math.round(Math.min(RANGE_ROUND_MS, at + 1800 + random() * 1600 - far * 200)),
      swing,
      rate: moving ? 1.3 + random() * 1.2 : 0,
    });
  }
  return targets;
}

/** Where a target is across its lane (m from the middle) at `ms` into the round. */
export function targetAcross(t: RangeTarget, ms: number): number {
  return t.x + t.swing * Math.sin(((ms - t.upAt) / 1000) * t.rate);
}

/** Whether a target can be hit at `ms`: up (not still flipping), and not yet down. */
export function targetUp(t: RangeTarget, ms: number): boolean {
  return ms >= t.upAt + TARGET_FLIP_MS / 2 && ms <= t.downAt;
}

/** What a hit `(u, v)` m from a target's middle scores. */
export function rangePoints(t: RangeTarget, u: number, v: number): number {
  const r = Math.hypot(u, v) / TARGET_RADIUS;
  const ring = r <= 0.25 ? 10 : r <= 0.6 ? 5 : r <= 1.02 ? 2 : 0;
  return ring * DISTANCE_BONUS[t.far]!;
}

/** What a round's score pays. */
export const rangePrize = (score: number) => Math.floor(score / RANGE_POINTS_PER_CASH);
