/**
 * Paintball at Splat Park (the course off the west end of Oak Street: see PAINTBALL_LOT).
 *
 * Sign up at the desk on the deck and you're dropped onto the field for a timed match,
 * everyone for themselves. The field never feels empty: computer players (bots) fill it up
 * to PAINT_FIGHTERS, and step aside as more people join.
 *
 * Shots are paint balls fired the way you face. The server decides what each one hits (the
 * first fighter or bunker along its line), so nobody can fake a tag. Get tagged and you're
 * out for a moment, then back in at the edge of the field, safe for a couple of seconds.
 *
 * Tags pay a little cash each; the match's top scorer gets a bonus on top.
 */
import { PAINT_COVER, PAINT_DESK, PAINT_FIELD, type Circle } from './layout';

/** What signing up costs. */
export const PAINT_FEE = 10;
/** How long a match lasts. */
export const PAINT_MATCH_MS = 120_000;
/** Out after being tagged, then back in. */
export const PAINT_OUT_MS = 3000;
/** Just back in: can't be tagged yet. */
export const PAINT_SAFE_MS = 2000;
/** How far a paint ball flies. */
export const PAINT_RANGE = 30;
/** How fast it flies (m/s): for drawing it; the server settles hits at once. */
export const PAINT_SPEED = 45;
/** How near a ball must pass a critter's middle to splat them. */
export const PAINT_HIT_RADIUS = 0.6;
/** Fastest you can fire. */
export const PAINT_FIRE_MS = 280;
/** Fighters on the field: bots make up the numbers. */
export const PAINT_FIGHTERS = 6;
/** Cash for each tag, and the match winner's bonus. */
export const PAINT_TAG_CASH = 4;
export const PAINT_WIN_CASH = 25;
/** How near the desk you must stand to sign up. */
export const PAINT_DESK_REACH = 2.8;
/** Too late to join a match with less than this left. */
export const PAINT_LATE_MS = 20_000;

/** Each fighter's paint, by their place in the match. */
export const PAINT_COLORS = [
  '#ff3d5a',
  '#3d8bff',
  '#ffd23d',
  '#3ddc84',
  '#ff7ad9',
  '#a46bff',
  '#ff9a3d',
  '#3de0e0',
] as const;

export const BOT_NAMES = [
  'Splatty',
  'Sarge',
  'Blue Blur',
  'Ricochet',
  'Goggles',
  'Pinky',
  'Dash',
  'Sniffles',
] as const;

interface Point {
  x: number;
  z: number;
}

/** Inside the field (the netting round it). */
export function onField(p: Point, slack = 0): boolean {
  return (
    p.x > PAINT_FIELD.minX - slack &&
    p.x < PAINT_FIELD.maxX + slack &&
    p.z > PAINT_FIELD.minZ - slack &&
    p.z < PAINT_FIELD.maxZ + slack
  );
}

/**
 * Walked off the field (out through the gap onto the deck). Up against the netting counts as
 * still on it: you can stand right on the field's edge, and that mustn't end your match.
 */
export const PAINT_LEAVE_SLACK = 1;
export const offField = (p: Point) => !onField(p, PAINT_LEAVE_SLACK);

/** Standing at the sign-up desk. */
export function atPaintDesk(p: Point, slack = 0): boolean {
  return Math.hypot(p.x - PAINT_DESK.x, p.z - PAINT_DESK.z) <= PAINT_DESK_REACH + slack;
}

/**
 * How far along a ray (from `from`, heading `dir`, a unit vector) it first passes within `r`
 * of `c`; null if it never does, or only behind the start.
 */
function rayCircle(from: Point, dir: Point, c: Circle, r = c.r): number | null {
  const fx = c.x - from.x;
  const fz = c.z - from.z;
  const along = fx * dir.x + fz * dir.z;
  const off2 = fx * fx + fz * fz - along * along;
  if (off2 > r * r) return null;
  const t = along - Math.sqrt(r * r - off2);
  return t >= 0 ? t : along >= 0 ? 0 : null;
}

/** Crouched, you're a smaller target. */
export const PAINT_CROUCH_RADIUS = 0.4;

/** The way a heading (rotY: 0 is +z) points. */
export function headingDir(yaw: number): Point {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

/**
 * Fire a paint ball from `from` heading `yaw` (rotY convention). It flies until it splats the
 * first fighter it passes close enough to, the first bunker or the field's edge, or runs out
 * of range. Returns who it hit (if anyone) and where it splatted.
 */
export function paintRay(
  from: Point,
  yaw: number,
  targets: ReadonlyArray<Point & { id: string; crouched?: boolean }>,
  cover: readonly Circle[] = PAINT_COVER,
): { hit: string | null; end: Point } {
  const dir = headingDir(yaw);
  let best = PAINT_RANGE;
  // The field's edge (the netting).
  const edges: number[] = [];
  if (dir.x > 0) edges.push((PAINT_FIELD.maxX - from.x) / dir.x);
  if (dir.x < 0) edges.push((PAINT_FIELD.minX - from.x) / dir.x);
  if (dir.z > 0) edges.push((PAINT_FIELD.maxZ - from.z) / dir.z);
  if (dir.z < 0) edges.push((PAINT_FIELD.minZ - from.z) / dir.z);
  for (const e of edges) if (e >= 0) best = Math.min(best, e);
  for (const c of cover) {
    const t = rayCircle(from, dir, c);
    if (t !== null && t < best) best = t;
  }
  let hit: string | null = null;
  for (const target of targets) {
    const r = target.crouched ? PAINT_CROUCH_RADIUS : PAINT_HIT_RADIUS;
    const t = rayCircle(from, dir, { x: target.x, z: target.z, r });
    if (t !== null && t < best) {
      best = t;
      hit = target.id;
    }
  }
  return { hit, end: { x: from.x + dir.x * best, z: from.z + dir.z * best } };
}

/** Whether a ball from `a` would reach `b` without a bunker in the way. */
export function clearShot(a: Point, b: Point, cover: readonly Circle[] = PAINT_COVER): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  if (d < 0.01) return true;
  const dir = { x: (b.x - a.x) / d, z: (b.z - a.z) / d };
  return cover.every((c) => {
    const t = rayCircle(a, dir, c);
    return t === null || t >= d;
  });
}

/** What a match pays a player: cash for each tag, and the bonus for coming top. */
export function paintPrize(tags: number, won: boolean): number {
  return tags * PAINT_TAG_CASH + (won ? PAINT_WIN_CASH : 0);
}
