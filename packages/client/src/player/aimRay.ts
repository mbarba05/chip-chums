/**
 * What a bullet hits. It's aimed from the camera (through the crosshair), but only what's
 * beyond the shooter counts. Whoever's first in the way gets it, unless there's a wall, a car
 * or the ground before them. The same walls as the server's (shotReach), so the two agree.
 */
import { BODY_TALL, BODY_WIDE, shotReach, type AreaLayout } from '@chip-chums/shared';
import type * as THREE from 'three';

export interface Body {
  id: string;
  x: number;
  y: number;
  z: number;
}
interface Round {
  x: number;
  z: number;
  r: number;
}
/** Shots over this high (m) clear the walls. */
const ROOFS = 9;
const CAR_TALL = 1.5;

/** How far along a ray (from `at`, going `dir`) it comes into an upright cylinder, or null. */
export function intoCylinder(
  at: THREE.Vector3,
  dir: THREE.Vector3,
  c: Round & { y: number; tall: number },
): number | null {
  const [ox, oz] = [at.x - c.x, at.z - c.z];
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-9) return null;
  const b = ox * dir.x + oz * dir.z;
  const under = b * b - a * (ox * ox + oz * oz - c.r * c.r);
  if (under < 0) return null;
  const root = Math.sqrt(under);
  const [near, far] = [(-b - root) / a, (-b + root) / a];
  if (far < 0) return null;
  const heightAt = (t: number) => at.y + dir.y * t - c.y;
  const inside = (t: number) => t >= 0 && heightAt(t) >= 0 && heightAt(t) <= c.tall;
  if (inside(near)) return near;
  // In over the top.
  if (Math.abs(dir.y) < 1e-6) return null;
  const top = (c.y + c.tall - at.y) / dir.y;
  return top > Math.max(0, near) && top < far ? top : null;
}

export function aimAt(
  area: AreaLayout,
  me: { x: number; z: number },
  eye: THREE.Vector3,
  dir: THREE.Vector3,
  range: number,
  bodies: readonly Body[],
  cars: ReadonlyArray<readonly Round[]>,
): { end: THREE.Vector3; id: string | null } {
  const flat = Math.hypot(dir.x, dir.z) || 1e-6;
  // Where along the ray it draws level with us.
  const start = Math.max(0, ((me.x - eye.x) * dir.x + (me.z - eye.z) * dir.z) / flat ** 2);
  let t = start + range;
  let id: string | null = null;
  if (dir.y < 0) t = Math.min(t, Math.max(start, (0.03 - eye.y) / dir.y));
  const from = { x: eye.x + dir.x * start, z: eye.z + dir.z * start };
  const wall = shotReach(area, from, { x: dir.x / flat, z: dir.z / flat }, range);
  if (wall < range && eye.y + dir.y * (start + wall / flat) < ROOFS)
    t = Math.min(t, start + wall / flat);
  for (const hull of cars)
    for (const c of hull) {
      const at = intoCylinder(eye, dir, { ...c, y: 0, tall: CAR_TALL });
      if (at !== null && at > start && at < t) t = at;
    }
  for (const b of bodies) {
    const at = intoCylinder(eye, dir, { ...b, r: BODY_WIDE, tall: BODY_TALL });
    // (Right up against us, the way in can be a bit behind us.)
    if (at !== null && at > start - 0.3 && at < t) [t, id] = [at, b.id];
  }
  return { end: eye.clone().addScaledVector(dir, t), id };
}
