/**
 * How a critter walks: the angles of its hips, knees and ankles at any moment of a stride, and
 * how high that holds its body, so whichever foot is down is on the ground.
 *
 * Angles turn about x: positive swings a limb back (and bends a knee, and points a toe down).
 */
import { MathUtils } from 'three';

/** Hip height, and the lengths of the leg's two bones. The ankle's a little off the ground. */
export const HIP = 0.74;
export const THIGH = 0.33;
export const SHIN = 0.33;
const ANKLE = HIP - THIGH - SHIN;
/** How far the shoe reaches ahead of and behind the ankle. */
const TOE = 0.28;
const HEEL = 0.15;

/** How far arms hang out from the sides. */
export const ARM_OUT = 0.24;
/** How bent an arm hangs. */
export const ELBOW_REST = -0.22;

export interface Leg {
  hip: number;
  knee: number;
  ankle: number;
}

export interface Stride {
  legs: [Leg, Leg];
  /** How far the body rises (or, mostly, dips) from standing straight. */
  lift: number;
  /** Shoulder swings and elbow bends, matching `legs`. */
  arms: [number, number];
  elbows: [number, number];
  /** Forward lean, the shoulders' turn against the hips, and the sway onto the standing leg. */
  lean: number;
  twist: number;
  sway: number;
}

const { clamp, lerp } = MathUtils;
const up = (x: number) => Math.max(0, x);

/** 0 strolling, 1 flat out. */
const running = (speed: number) => clamp((speed - 3) / 6, 0, 1);
const reach = (speed: number) => Math.min(1, 0.3 + 0.075 * speed);

/** How fast the stride turns over (radians a second), so that feet don't skate. */
export function cadence(speed: number): number {
  const ground = 2 * HIP * Math.sin(reach(speed)); // covered with one foot down
  return Math.max(3, (Math.PI * speed) / ground / (1 + 0.6 * running(speed)));
}

/** How far below the hip the lowest point of a leg's foot is. */
export function footDepth({ hip, knee, ankle }: Leg): number {
  const pitch = hip + knee + ankle;
  return (
    THIGH * Math.cos(hip) +
    SHIN * Math.cos(hip + knee) +
    ANKLE * Math.cos(pitch) +
    Math.max(TOE * Math.sin(pitch), -HEEL * Math.sin(pitch))
  );
}

function leg(phase: number, move: number, run: number, swing: number): Leg {
  // On the ground while it swings back (cos > 0), in the air while it comes forward.
  const air = up(-Math.cos(phase));
  const hip = (swing * Math.sin(phase) - 0.1 - 0.12 * run) * move;
  // It folds as it leaves the ground, and is nearly straight again to land.
  const fold = up(Math.sin(phase - Math.PI / 2 + 0.4));
  const knee = (0.12 + 0.1 * run + (0.85 + 0.75 * run) * fold) * move;
  // The foot lands on its heel, lies flat, and pushes off from the toe.
  const push = 0.75 * up(Math.sin(phase - Math.PI / 4)) ** 2;
  const land = 0.3 * up(-Math.sin(phase - 0.3)) ** 3;
  const pitch = lerp((push - land) * move, (hip + knee) * 0.8, air);
  return { hip, knee, ankle: clamp(pitch - hip - knee, -0.9, 0.7) };
}

export function strideAt(phase: number, speed: number): Stride {
  const move = clamp(speed / 1.2, 0, 1);
  const run = running(speed);
  const swing = reach(speed);
  const s = Math.sin(phase);
  const legs: [Leg, Leg] = [leg(phase, move, run, swing), leg(phase + Math.PI, move, run, swing)];
  const arm = (side: number) => side * s * swing * (0.75 + 0.15 * run) * move;
  const elbow = (side: number) =>
    ELBOW_REST - (0.15 + 0.95 * run) * move - 0.35 * up(-side * s) * move;
  return {
    legs,
    // Running, there's a moment with neither foot down, when the legs are furthest apart.
    lift: Math.max(footDepth(legs[0]), footDepth(legs[1])) - HIP + 0.1 * run * s * s,
    arms: [arm(-1), arm(1)],
    elbows: [elbow(-1), elbow(1)],
    lean: (0.03 + 0.15 * run) * move,
    twist: s * (0.1 + 0.08 * run) * move,
    sway: -Math.cos(phase) * 0.035 * (1 - 0.6 * run) * move,
  };
}
