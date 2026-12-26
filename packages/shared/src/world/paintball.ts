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
import { PAINT_COVER, PAINT_DESK, PAINT_FIELD, type Circle, type PaintCover } from './layout';

/** What signing up costs. */
export const PAINT_FEE = 10;
/** How long a match lasts. */
export const PAINT_MATCH_MS = 120_000;
/** Out after being tagged, then back in. */
export const PAINT_OUT_MS = 3000;
/** Just back in: can't be tagged yet. */
export const PAINT_SAFE_MS = 2000;
/** How far a paint ball flies: right across the field, corner to corner. */
export const PAINT_RANGE = 100;
/** How fast it flies (m/s): for drawing it; the server settles hits at once. */
export const PAINT_SPEED = 90;
/** How near a ball must pass a critter's middle to splat them: as wide as they're drawn. */
export const PAINT_HIT_RADIUS = 0.65;
/** Fastest you can fire. */
export const PAINT_FIRE_MS = 280;
/** A shot may reach the server this much early: they don't all take as long to get there. */
export const PAINT_FIRE_EARLY_MS = 120;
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

/**
 * How far along a ball first touches an upright post `tall` high: its side, or its top on the
 * way down. The ball starts `eye` up and climbs `climb` for each meter across.
 */
function rayPost(
  from: Point,
  dir: Point,
  c: Circle,
  tall: number,
  eye: number,
  climb: number,
): number | null {
  const near = rayCircle(from, dir, c);
  if (near === null) return null;
  if (eye + climb * near <= tall) return near;
  if (climb >= 0) return null;
  // Too high as it gets there, but coming down: does it land on top before it's past?
  const along = (c.x - from.x) * dir.x + (c.z - from.z) * dir.z;
  const down = (tall - eye) / climb;
  return down <= 2 * along - near ? down : null;
}

/** The same for a cone narrowing to a point `tip` up: stepped along, a few cm at a time. */
function rayCone(
  from: Point,
  dir: Point,
  c: Circle,
  tip: number,
  yAt: (t: number) => number,
): number | null {
  const near = rayCircle(from, dir, c);
  if (near === null) return null;
  for (let t = near; t <= near + 2 * c.r; t += 0.04) {
    const r = c.r * (1 - yAt(t) / tip);
    if (r > 0 && Math.hypot(from.x + dir.x * t - c.x, from.z + dir.z * t - c.z) <= r) return t;
  }
  return null;
}

/** Crouched, you're a smaller target. */
export const PAINT_CROUCH_RADIUS = 0.6;
/**
 * Where a ball leaves from (your eyes: the crosshair), standing and crouched: as high as a
 * critter's eyes are drawn, and crouched, just over the low walls.
 */
export const PAINT_EYE = 2.05;
export const PAINT_EYE_CROUCHED = 1.6;
/** How tall a player is to a ball, standing and crouched: the top of the head, ears not counted. */
export const PAINT_BODY = 2.5;
export const PAINT_BODY_CROUCHED = 2.15;
/** How far up or down you can fire (radians). */
export const PAINT_MAX_PITCH = 1.45;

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
  cover: ReadonlyArray<Circle & Partial<PaintCover>> = PAINT_COVER,
  pitch = 0,
  eye = PAINT_EYE,
): { hit: string | null; end: Point; endY: number } {
  const dir = headingDir(yaw);
  // Straight along where you look: up (or down) this much for each meter across.
  const p = Math.max(-PAINT_MAX_PITCH, Math.min(PAINT_MAX_PITCH, pitch));
  const climb = Math.tan(p);
  const cos = Math.cos(p);
  const yAt = (t: number) => eye + climb * t;
  // Its range is along the ball's path, not across the ground.
  let best = PAINT_RANGE * cos;
  // Aimed down, it hits the ground.
  if (climb < 0) best = Math.min(best, eye / -climb);
  // The field's edge (the netting).
  const edges: number[] = [];
  if (dir.x > 0) edges.push((PAINT_FIELD.maxX - from.x) / dir.x);
  if (dir.x < 0) edges.push((PAINT_FIELD.minX - from.x) / dir.x);
  if (dir.z > 0) edges.push((PAINT_FIELD.maxZ - from.z) / dir.z);
  if (dir.z < 0) edges.push((PAINT_FIELD.minZ - from.z) / dir.z);
  for (const e of edges) if (e >= 0) best = Math.min(best, e);
  // Bunkers, unless it's high enough to clear them where it gets there.
  for (const c of cover) {
    const t = c.tip
      ? rayCone(from, dir, c, c.tip, yAt)
      : rayPost(from, dir, c, c.h ?? Infinity, eye, climb);
    if (t !== null && t < best) best = t;
  }
  let hit: string | null = null;
  for (const target of targets) {
    const r = target.crouched ? PAINT_CROUCH_RADIUS : PAINT_HIT_RADIUS;
    const tall = target.crouched ? PAINT_BODY_CROUCHED : PAINT_BODY;
    const t = rayPost(from, dir, { x: target.x, z: target.z, r }, tall, eye, climb);
    if (t === null || t >= best) continue;
    best = t;
    hit = target.id;
  }
  return {
    hit,
    end: { x: from.x + dir.x * best, z: from.z + dir.z * best },
    endY: Math.max(0, yAt(best)),
  };
}

/** The pitch that sends a ball from your eyes at a player's middle, `d` meters away. */
export function pitchAt(d: number, eye: number, crouched: boolean): number {
  const mid = (crouched ? PAINT_BODY_CROUCHED : PAINT_BODY) / 2;
  return Math.atan2(mid - eye, Math.max(0.01, d));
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
