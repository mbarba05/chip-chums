/**
 * Slapping: walk up to another player and press F. They go flying (a few meters
 * back, the way the slap pushed them, stopping short of any wall), land flat on
 * their back, lie there a moment seeing stars, and get up. Purely for laughs: it
 * costs nothing and takes nothing.
 *
 * The server decides where they land (slapLanding), so everyone sees the same
 * flight; while they're down, their moves are ignored.
 */
import type { AreaLayout } from './layout';
import { tryMove } from './movement';

/** How close you must be to slap someone (center to center, m). */
export const SLAP_REACH = 2;
/** How long between your slaps (ms). */
export const SLAP_COOLDOWN_MS = 1500;
/** How far a slap throws someone, at most (m). */
export const SLAP_THROW = 5.5;
/** How long they're in the air, and how long until they're up again (ms). */
export const SLAP_FLIGHT_MS = 700;
export const SLAP_DOWN_MS = 2600;

interface Spot {
  x: number;
  z: number;
  level: number;
}

/**
 * Where someone at `at` lands when slapped by someone at `by`: thrown straight away from
 * them (or backwards from `facing`, if they're on top of each other), step by step until
 * the next step would go through a wall, an obstacle or onto stairs.
 */
export function slapLanding(
  area: AreaLayout,
  by: { x: number; z: number },
  at: Spot,
  facing = 0,
  /** How far they go (further from someone strong). */
  reach = SLAP_THROW,
): Spot {
  let dx = at.x - by.x;
  let dz = at.z - by.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.05) {
    dx = -Math.sin(facing);
    dz = -Math.cos(facing);
  } else {
    dx /= length;
    dz /= length;
  }
  const STEP = 0.25;
  let spot = at;
  for (let d = STEP; d <= reach + 1e-9; d += STEP) {
    const next = tryMove(area, spot, at.x + dx * d, at.z + dz * d);
    if (!next || next.level !== at.level) break;
    spot = next;
  }
  return spot;
}
