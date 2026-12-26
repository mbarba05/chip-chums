/**
 * Fighting: fists and guns. Two quick punches stagger someone and the third is the big slap
 * that sends them flying (slap.ts). Guns come from the stand at Chip Range and only work out
 * of doors: not in the casino, the shops or anybody's home. Nobody dies: out of health, you
 * keel over seeing stars, and come round a few seconds later (body.ts).
 *
 * You say what you hit; the server checks that it could be so (near enough, the way you were
 * facing, nothing solid between), and takes off the health.
 */
import type { AreaLayout } from './layout';
import { isWalkable } from './movement';

export const GUN_IDS = ['pistol', 'smg', 'shotgun'] as const;
export type GunId = (typeof GUN_IDS)[number];

export interface Gun {
  name: string;
  about: string;
  price: number;
  /** Health off for each bullet (or pellet), and how many go at once. */
  damage: number;
  pellets: number;
  /** Between shots (ms), and whether holding the button keeps it going. */
  gapMs: number;
  auto: boolean;
  mag: number;
  reloadMs: number;
  /** How far it carries (m), and how wide it sprays (radians either way), aimed and not. */
  range: number;
  spread: { aimed: number; hip: number };
}

export const GUNS: Record<GunId, Gun> = {
  pistol: {
    name: 'Pistol',
    about: 'Steady and true',
    price: 300,
    damage: 14,
    pellets: 1,
    gapMs: 280,
    auto: false,
    mag: 12,
    reloadMs: 1300,
    range: 45,
    spread: { aimed: 0.004, hip: 0.025 },
  },
  smg: {
    name: 'Submachine gun',
    about: 'Hold it down and hope',
    price: 900,
    damage: 7,
    pellets: 1,
    gapMs: 95,
    auto: true,
    mag: 30,
    reloadMs: 1800,
    range: 35,
    spread: { aimed: 0.018, hip: 0.05 },
  },
  shotgun: {
    name: 'Shotgun',
    about: 'Best up close',
    price: 1200,
    damage: 9,
    pellets: 7,
    gapMs: 850,
    auto: false,
    mag: 6,
    reloadMs: 2200,
    range: 18,
    spread: { aimed: 0.05, hip: 0.07 },
  },
};

/** A shot may come this much early (ms): messages bunch up on the way. */
export const SHOT_EARLY_MS = 60;
/** How high a gun is held, how tall and how wide a critter is to hit (m). */
export const GUN_HEIGHT = 1.3;
export const BODY_TALL = 2.5;
export const BODY_WIDE = 0.55;
/** Just back on your feet: nobody can hurt you for this long (ms). */
export const UP_AGAIN_SAFE_MS = 4000;

/** Punches: how often (ms), how soon the next must follow to count as a run of them, what they do. */
export const PUNCH_GAP_MS = 380;
export const COMBO_MS = 1500;
export const punchDamage = (strength: number): number => 5 + strength;
export const PUNCH_SHOVE = 0.45;

/** What it takes to put a police officer down, and for how long (ms). */
export const OFFICER_HEALTH = 60;
export const OFFICER_DOWN_MS = 9000;

/** Thicker than this (m) and a shot doesn't get through: walls do, lamp posts and hedges don't. */
const WALL = 1.6;
const STEP = 0.4;

/**
 * How far a shot along the ground gets from `from` before a wall stops it, up to `range` (m).
 * `dir` is a unit vector.
 */
export function shotReach(
  area: AreaLayout,
  from: { x: number; z: number },
  dir: { x: number; z: number },
  range: number,
): number {
  let solid = 0;
  for (let d = STEP; d < range; d += STEP) {
    solid = isWalkable(area, from.x + dir.x * d, from.z + dir.z * d) ? 0 : solid + STEP;
    if (solid > WALL) return d - solid;
  }
  return range;
}

/** Could someone at `from`, facing `yaw`, have hit someone at `to`? (Give or take some lag.) */
export function couldHit(
  area: AreaLayout,
  gun: GunId,
  from: { x: number; z: number },
  yaw: number,
  to: { x: number; z: number },
): boolean {
  const { range, spread } = GUNS[gun];
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const d = Math.hypot(dx, dz);
  if (d < 0.5) return true;
  if (d > range + 3) return false;
  const turn = Math.atan2(dx, dz) - yaw;
  const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
  // (Two metres either side, for how far they may have run since.)
  if (off > spread.hip + Math.atan2(BODY_WIDE + 2, d)) return false;
  return shotReach(area, from, { x: dx / d, z: dz / d }, d) >= d - 1;
}
