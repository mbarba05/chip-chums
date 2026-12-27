/**
 * Your critter's body: health, stamina, and how fit you are (see the gym, Paw Power).
 *
 * Health is the server's to keep, and the fitter you are (at either), the more you can have. Slaps and car crashes knock some off; it comes back
 * slowly by itself (faster sitting down), and quickly with food or a protein shake. Run it
 * down to nothing and you faint on the spot for a few seconds, then come round with a bit.
 * Low on health, you can't run.
 *
 * Stamina is for running: it drains while you sprint and refills when you stop. Run dry and
 * you're down to a walk until you've got some breath back. It's worked out on your own
 * screen (it only ever slows you down), but how much you have comes from your fitness.
 *
 * Fitness is two levels, 1 to 10, earned with workouts at the gym and saved to your account
 * (counted from 0 inside, for the sums; shown from 1 with shownLevel):
 * - Endurance (the treadmill): more stamina, and it comes back faster.
 * - Strength (the bench press and the punching bag): your slaps throw people further and
 *   hurt more.
 */

/** The most health you can have: to start with, and for each level of endurance or strength. */
export const START_HEALTH = 130;
export const HEALTH_PER_LEVEL = 6;
export const maxHealth = (endurance: number, strength: number): number =>
  START_HEALTH + HEALTH_PER_LEVEL * (endurance + strength);
/** Health back each second by itself, and how much faster sitting down. */
export const HEALTH_REGEN = 0.5;
export const SEATED_REGEN = 3;
/** Fainting: down this long, and back up with this much health. */
export const FAINT_MS = 5000;
export const FAINT_WAKE_HEALTH = 40;
/** Below this, too worn out to run. */
export const LOW_HEALTH = 25;
/** What a car crash takes off the driver. */
export const CRASH_DAMAGE = 6;

/** Saved on your account (inside your stats). */
export interface BodyStats {
  health: number;
  enduranceXp: number;
  strengthXp: number;
}

export const freshBody = (): BodyStats => ({ health: START_HEALTH, enduranceXp: 0, strengthXp: 0 });
export const mostHealth = (b: BodyStats): number =>
  maxHealth(fitnessLevel(b.enduranceXp), fitnessLevel(b.strengthXp));

/** What your screen needs to know about your body. */
export interface BodyView {
  health: number;
  /** The most you can have. */
  maxHealth: number;
  endurance: number;
  strength: number;
  /** Progress to the next level of each (0–1; 1 at the top level). */
  enduranceNext: number;
  strengthNext: number;
}

/** Experience needed for each level (shown as levels 1 to 10). */
export const LEVEL_XP = [0, 10, 25, 45, 70, 100, 140, 190, 250, 320] as const;
export const MAX_LEVEL = LEVEL_XP.length - 1;
/** A level the way players see it: everyone starts at level 1. */
export const shownLevel = (level: number) => level + 1;

export function fitnessLevel(xp: number): number {
  let level = 0;
  while (level < MAX_LEVEL && xp >= LEVEL_XP[level + 1]!) level++;
  return level;
}

/** How far through the current level (0–1). */
export function levelProgress(xp: number): number {
  const level = fitnessLevel(xp);
  if (level >= MAX_LEVEL) return 1;
  const from = LEVEL_XP[level]!;
  return (xp - from) / (LEVEL_XP[level + 1]! - from);
}

export function bodyView(b: BodyStats): BodyView {
  return {
    health: Math.round(b.health),
    maxHealth: mostHealth(b),
    endurance: fitnessLevel(b.enduranceXp),
    strength: fitnessLevel(b.strengthXp),
    enduranceNext: levelProgress(b.enduranceXp),
    strengthNext: levelProgress(b.strengthXp),
  };
}

// ------------------------------------------------------------------ stamina

/** How much stamina you have, by endurance level. */
export const staminaMax = (endurance: number) => 130 + 15 * endurance;
/** Used up each second of sprinting. */
export const STAMINA_DRAIN = 22;
/** Used up each second of swimming at your own pace. */
export const SWIM_DRAIN = 4;
/** Swimming builds endurance too: a point for this many metres. (A set at the gym's quicker.) */
export const SWIM_XP_M = 40;
/** Back each second not sprinting (after a breath), by endurance level. */
export const staminaRegen = (endurance: number) => 20 + 3 * endurance;
/** Seconds after you stop sprinting before it starts coming back. */
export const STAMINA_PAUSE = 0.7;
/** Run dry: walking only until you've this share back. */
export const STAMINA_RECOVER = 0.3;

/** One frame of stamina: drain while sprinting (or, slower, swimming), refill a moment after stopping. */
export function stepStamina(
  s: { value: number; rest: number; winded: boolean },
  sprinting: boolean,
  endurance: number,
  dt: number,
  swimming = false,
): { value: number; rest: number; winded: boolean } {
  const max = staminaMax(endurance);
  if ((sprinting || swimming) && !s.winded) {
    const value = Math.max(0, s.value - (sprinting ? STAMINA_DRAIN : SWIM_DRAIN) * dt);
    return { value, rest: 0, winded: value <= 0 };
  }
  const rest = s.rest + dt;
  const value =
    rest < STAMINA_PAUSE ? s.value : Math.min(max, s.value + staminaRegen(endurance) * dt);
  return { value, rest, winded: s.winded && value < max * STAMINA_RECOVER };
}

// ------------------------------------------------------------------ strength

/** How far a slap throws someone, as a share of the usual, by the slapper's strength. */
export const slapThrowScale = (strength: number) => 1 + 0.06 * strength;
/** What a slap takes off, by the slapper's strength. */
export const slapDamage = (strength: number) => 10 + 2 * strength;

// ------------------------------------------------------------------ the gym

export const GYM_STATIONS = ['treadmill', 'bench', 'bag'] as const;
export type GymStation = (typeof GYM_STATIONS)[number];

export const GYM_INFO: Record<
  GymStation,
  { name: string; emoji: string; trains: 'endurance' | 'strength'; how: string }
> = {
  treadmill: {
    name: 'Treadmill',
    emoji: '🏃',
    trains: 'endurance',
    how: 'Tap A and D in turn to keep running',
  },
  bench: {
    name: 'Bench press',
    emoji: '🏋️',
    trains: 'strength',
    how: 'Press Space when the marker is in the green',
  },
  bag: {
    name: 'Punching bag',
    emoji: '🥊',
    trains: 'strength',
    how: 'Press Space when the marker is in the green',
  },
};

/** What a set costs, how long it lasts, and its most reps. */
export const GYM_SET_FEE = 5;
export const GYM_SET_MS = 20_000;
/** Treadmill: steps (A/D in turn) at most this many a second count. */
export const TREADMILL_MAX_RATE = 6;
/** Lifting and punching: this many tries at the green zone a set. */
export const LIFT_TRIES = 10;

/** The most reps a set can have (anything more is made up). */
export function maxReps(station: GymStation): number {
  return station === 'treadmill' ? Math.ceil((GYM_SET_MS / 1000) * TREADMILL_MAX_RATE) : LIFT_TRIES;
}

/** Experience for a set: a full-effort set gives about 10. */
export function setXp(station: GymStation, reps: number): number {
  const share = Math.min(1, Math.max(0, reps) / (station === 'treadmill' ? 90 : LIFT_TRIES));
  return Math.round(share * 10 * 10) / 10;
}

/** A protein shake at the gym's counter: its price and the health it gives. */
export const SHAKE_PRICE = 8;
export const SHAKE_HEALTH = 30;

/**
 * The lifting game: a marker sweeps back and forth along a bar; the green zone sits in the
 * middle, narrower the stronger you are (heavier weights). Where the marker is (0–1) `ms`
 * into a try.
 */
export const LIFT_SWEEP_MS = 1100;
export function liftMarker(ms: number): number {
  const t = (ms % (2 * LIFT_SWEEP_MS)) / LIFT_SWEEP_MS;
  return t <= 1 ? t : 2 - t;
}
export function liftZone(strength: number, center = 0.5): { from: number; to: number } {
  const half = Math.max(0.07, 0.16 - strength * 0.008);
  return { from: center - half, to: center + half };
}

/**
 * The green zone doesn't sit still: each try it starts somewhere new (`start`, 0–1) and
 * drifts back and forth along the bar, further the stronger you are. Its middle, `ms` into
 * the try.
 */
export function liftZoneCenter(start: number, ms: number, strength: number): number {
  const from = 0.25 + start * 0.5;
  const drift = 0.1 + strength * 0.012;
  return Math.min(0.85, Math.max(0.15, from + drift * Math.sin(ms / 480 + start * 6)));
}

/** A lifting set can end early, once all its tries are used: but not quicker than this. */
export const LIFT_MIN_MS = 6000;
