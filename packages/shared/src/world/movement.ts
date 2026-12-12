/**
 * Movement rules shared by the client (prediction) and the server (validation).
 *
 * The client moves the player immediately using these functions; the server
 * re-checks the result with `isWalkable`. Because both sides use the same
 * code, honest players never get corrected.
 */
import { clampToBounds, type AreaLayout } from './layout';

/** Walking speed in world units per second. Below the server's limit, with headroom for jitter. */
export const WALK_SPEED = 6;

/** A point is walkable if it is inside the bounds and outside every obstacle. */
export function isWalkable(area: AreaLayout, x: number, z: number): boolean {
  const { minX, maxX, minZ, maxZ } = area.bounds;
  if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
  return area.obstacles.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r);
}

/**
 * Move from (x, z) by (dx, dz), sliding along walls and around obstacles
 * instead of stopping dead. The result is always walkable if the start was.
 */
export function stepMovement(
  area: AreaLayout,
  x: number,
  z: number,
  dx: number,
  dz: number,
): { x: number; z: number } {
  let next = clampToBounds(area, x + dx, z + dz);
  // Push out of any obstacle we walked into (a few passes handle overlapping circles).
  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    for (const o of area.obstacles) {
      const ox = next.x - o.x;
      const oz = next.z - o.z;
      const d = Math.hypot(ox, oz);
      if (d < o.r) {
        const nx = d > 1e-6 ? ox / d : 1;
        const nz = d > 1e-6 ? oz / d : 0;
        next = clampToBounds(area, o.x + nx * (o.r + 1e-3), o.z + nz * (o.r + 1e-3));
        pushed = true;
      }
    }
    if (!pushed) break;
  }
  // If pushing left us somewhere invalid (e.g. squeezed against a wall), stay put.
  return isWalkable(area, next.x, next.z) ? next : { x, z };
}
