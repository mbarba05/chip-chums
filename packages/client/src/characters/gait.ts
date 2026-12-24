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

/** What makes one critter's walk its own. All but `lean` and `roll` are next to an easy walk's 1. */
export interface Manner {
  /** How long its steps are (and so how quick). */
  stride: number;
  /** How far its arms swing, how far out they hang, and how bent they are. */
  arms: number;
  wide: number;
  elbows: number;
  /** Its shoulders' turn, and how far it shifts onto the standing leg. */
  twist: number;
  sway: number;
  /** Extra lean forward (back, if less than 0), and rolling side to side (radians). */
  lean: number;
  roll: number;
  /** A spring in its step (metres), and a nod of the head with it (radians). */
  bounce: number;
  nod: number;
}

export const EASY: Manner = {
  stride: 1,
  arms: 1,
  wide: 1,
  elbows: 1,
  twist: 1,
  sway: 1,
  lean: 0,
  roll: 0,
  bounce: 0,
  nod: 0,
};

/** Ways of walking. */
export const MANNERS = {
  easy: EASY,
  strut: { ...EASY, stride: 1.12, arms: 1.3, wide: 1.35, twist: 1.9, lean: -0.07, nod: 0.03 },
  bouncy: { ...EASY, stride: 0.86, arms: 1.15, elbows: 1.9, bounce: 0.045, nod: 0.06 },
  waddle: { ...EASY, stride: 0.72, arms: 0.6, wide: 1.7, sway: 2.1, roll: 0.085, twist: 1.4 },
  prim: { ...EASY, stride: 0.8, arms: 0.45, wide: 0.75, elbows: 2.6, twist: 0.5, lean: -0.03 },
  shuffle: { ...EASY, stride: 0.66, arms: 0.4, elbows: 1.5, twist: 0.6, lean: 0.12, nod: 0.02 },
  swagger: { ...EASY, stride: 1.05, arms: 0.85, wide: 1.5, twist: 1.5, sway: 1.8, roll: 0.045 },
} as const satisfies Record<string, Manner>;

/** Someone's own walk, always the same one for the same `who`: one of those, more or less. */
export function mannerOf(who: string): Manner {
  let h = 2166136261;
  for (let i = 0; i < who.length; i++) h = Math.imul(h ^ who.charCodeAt(i), 16777619);
  /** Another number from 0 to 1. */
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h = Math.imul(h ^ (h >>> 13), 3266489917);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const all = Object.values(MANNERS);
  const own: Manner = { ...all[Math.floor(next() * all.length)]! };
  for (const k of Object.keys(own) as (keyof Manner)[])
    own[k] *= k === 'stride' ? 0.94 + 0.12 * next() : 0.8 + 0.4 * next();
  return own;
}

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
  /** Tipping from side to side, the spring in the body over the hips, and the head's nod. */
  roll: number;
  bounce: number;
  nod: number;
}

const { clamp, lerp } = MathUtils;
const up = (x: number) => Math.max(0, x);

/** 0 strolling, 1 flat out. */
const running = (speed: number) => clamp((speed - 3) / 6, 0, 1);
/** Flat out, everyone runs much the same: their own way of walking fades as they speed up. */
const own = (value: number, run: number, plain = 1) => lerp(value, plain, 0.75 * run);
const reach = (speed: number, manner: Manner) =>
  Math.min(1, (0.3 + 0.075 * speed) * own(manner.stride, running(speed)));

/** How fast the stride turns over (radians a second), so that feet don't skate. */
export function cadence(speed: number, manner: Manner = EASY): number {
  const ground = 2 * HIP * Math.sin(reach(speed, manner)); // covered with one foot down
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

export function strideAt(phase: number, speed: number, manner: Manner = EASY): Stride {
  const move = clamp(speed / 1.2, 0, 1);
  const run = running(speed);
  const swing = reach(speed, manner);
  const m = (k: keyof Manner, plain = 1) => own(manner[k], run, plain);
  const s = Math.sin(phase);
  const legs: [Leg, Leg] = [leg(phase, move, run, swing), leg(phase + Math.PI, move, run, swing)];
  const arm = (side: number) => side * s * swing * (0.75 + 0.15 * run) * m('arms') * move;
  const elbow = (side: number) =>
    ELBOW_REST - (0.15 + 0.95 * run) * m('elbows') * move - 0.35 * up(-side * s) * move;
  return {
    legs,
    // Running, there's a moment with neither foot down, when the legs are furthest apart.
    lift: Math.max(footDepth(legs[0]), footDepth(legs[1])) - HIP + 0.1 * run * s * s,
    arms: [arm(-1), arm(1)],
    elbows: [elbow(-1), elbow(1)],
    lean: (0.03 + 0.15 * run + m('lean', 0)) * move,
    twist: s * (0.1 + 0.08 * run) * m('twist') * move,
    sway: -Math.cos(phase) * 0.035 * (1 - 0.6 * run) * m('sway') * move,
    roll: Math.cos(phase) * m('roll', 0) * move,
    // Highest as each leg passes under, twice a stride.
    bounce: Math.cos(2 * phase) * m('bounce', 0) * move,
    nod: Math.cos(2 * phase + 0.6 + Math.PI) * m('nod', 0) * move,
  };
}
