/**
 * Decorating by looking (as in Fallout's workshop): which thing in the room the crosshair is
 * on, and where on the floor it points. Plain sums, so they can be tested without a screen.
 */
import { footprint, type FurnitureId, type PlacedItem } from '@chip-chums/shared';

/** From your eyes, the way you're looking (a unit vector), in the room's own coordinates. */
export interface Look {
  from: { x: number; y: number; z: number };
  dir: { x: number; y: number; z: number };
}

/** A little leeway round a thing, so a thin lamp isn't fiddly to point at. */
const LEEWAY = 0.06;

/** Where a look enters a box standing on the floor: how far away, or null if it misses. */
function hits(look: Look, p: PlacedItem, high: number): number | null {
  const r = footprint(p);
  let near = 0;
  let far = Infinity;
  for (const [from, dir, lo, hi] of [
    [look.from.x, look.dir.x, r.minX - LEEWAY, r.maxX + LEEWAY],
    [look.from.y, look.dir.y, 0, high],
    [look.from.z, look.dir.z, r.minZ - LEEWAY, r.maxZ + LEEWAY],
  ] as const) {
    if (Math.abs(dir) < 1e-9) {
      if (from < lo || from > hi) return null;
      continue;
    }
    const a = (lo - from) / dir;
    const b = (hi - from) / dir;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : null;
}

/** Which of the things you're looking at (the nearest one the look meets), or -1. */
export function lookedAt(
  look: Look,
  items: readonly PlacedItem[],
  high: (item: FurnitureId) => number,
  reach: number,
): number {
  let best = -1;
  let bestAt = reach;
  items.forEach((p, i) => {
    const at = hits(look, p, high(p.item));
    if (at !== null && at < bestAt) [best, bestAt] = [i, at];
  });
  return best;
}

/** The spot on the floor you're looking at, kept between `min` and `max` meters from you. */
export function floorSpot(look: Look, min: number, max: number): { x: number; z: number } {
  const { from, dir } = look;
  const flat = Math.hypot(dir.x, dir.z) || 1e-9;
  // Level or upward, the look never meets the floor: as far off as it goes.
  const meets = dir.y < -1e-3 ? (from.y / -dir.y) * flat : max;
  const out = Math.min(max, Math.max(min, meets));
  return { x: from.x + (dir.x / flat) * out, z: from.z + (dir.z / flat) * out };
}
