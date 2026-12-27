/**
 * Movement rules shared by the client (prediction) and the server (validation).
 *
 * The client moves the player immediately using these functions; the server
 * re-checks the result with `tryMove`. Because both sides use the same code,
 * honest players never get corrected.
 *
 * Positions are 2D (x, z) plus a floor `level`. Height is never sent: it
 * follows from where you stand (a floor's height, or partway up the stairs).
 */
import {
  ROOF_LEVEL,
  clampToBounds,
  levelOf,
  regionsOn,
  type AreaLayout,
  type Circle,
  type Rect,
  type Stairs,
} from './layout';
import { onDownsRail } from './downs';
import { onGrass } from './grass';
import { onRoof, roofAt, roofStep } from './roofs';
import { besidePier, feetInSea, inSea } from './sea';
import { BRIDGE, groundUnder, standHeight, terrainHeight } from './speedway';

/** Walking speed in world units per second. Below the server's limit, with headroom for jitter. */
export const WALK_SPEED = 6;

/** Holding Shift: running speed. The server's speed limit allows for it. */
export const SPRINT_SPEED = 9.5;

/** Where someone stands: a point on the floor plan, and which floor. */
export interface Placement {
  x: number;
  z: number;
  level: number;
}

const inRect = (r: Rect, x: number, z: number) =>
  x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;

/** The stairs at a point (if any), and how far up them it is (0 bottom, 1 top). */
export function stairsAt(
  area: AreaLayout,
  x: number,
  z: number,
): { stairs: Stairs; progress: number } | null {
  for (const stairs of area.stairs) {
    if (!inRect(stairs, x, z)) continue;
    const [lo, hi, at] =
      stairs.axis === 'x' ? [stairs.minX, stairs.maxX, x] : [stairs.minZ, stairs.maxZ, z];
    const t = (at - lo) / (hi - lo);
    return { stairs, progress: stairs.ascends === 1 ? t : 1 - t };
  }
  return null;
}

/** Which floor you're on partway up a flight: the top floor once you're past halfway. */
const levelOnStairs = (s: Stairs, progress: number) => (progress >= 0.5 ? s.to : s.from);

/** A floor's height (0 for the ground floor, or a level the layout doesn't list). */
export function floorHeight(area: AreaLayout, level: number): number {
  return area.floors.find((f) => f.level === level)?.y ?? 0;
}

/**
 * How high someone standing here is: a floor's height, partway up the stairs, or (out of
 * doors, on the ground) on a hill at the speedway or down in the sea.
 */
export function heightAt(area: AreaLayout, x: number, z: number, level: number): number {
  if (level === ROOF_LEVEL) return roofAt(x, z)?.y ?? 0;
  const on = stairsAt(area, x, z);
  if (!on) {
    const floor = floorHeight(area, level);
    return level === 0 && area.outdoors
      ? floor + terrainHeight(x, z) + standHeight(x, z) + feetInSea(x, z)
      : floor;
  }
  const bottom = floorHeight(area, on.stairs.from);
  return bottom + (floorHeight(area, on.stairs.to) - bottom) * on.progress;
}

/**
 * How high someone's feet are, given how high they were a moment ago: that's what says
 * whether they're on the Pretzel's bridge or under it.
 */
export function feetAt(
  area: AreaLayout,
  x: number,
  z: number,
  level: number,
  wasY: number,
): number {
  return level === 0 && area.outdoors && groundUnder(x, z, wasY) === BRIDGE.height
    ? BRIDGE.height
    : heightAt(area, x, z, level);
}

/** Out on the grass beside a street, clear of whatever's built on it, or in the sea. */
const openGround = (area: AreaLayout, x: number, z: number, level: number, r = BODY_RADIUS) =>
  level === 0 && Boolean(area.outdoors) && (onGrass(x, z, r) || inSea(x, z));

/**
 * Kept to a floor's ground, like clampToBounds. The grass and sea count too. (Off their edges
 * the nearest of the regions may be a street away: you don't get moved there, just refused.)
 */
export function keepToGround(
  area: AreaLayout,
  x: number,
  z: number,
  level = 0,
): { x: number; z: number } {
  if (openGround(area, x, z, level)) return { x, z };
  // (Nor up onto the pier, out of the water beside it.)
  if (level === 0 && area.outdoors && besidePier(x, z)) return { x, z };
  const p = clampToBounds(area, x, z, level);
  return Math.hypot(p.x - x, p.z - z) > 1 && level === 0 && area.outdoors ? { x, z } : p;
}

/** Inside one of a floor's regions (the bounds included), or within `slack` of one. */
function onGround(area: AreaLayout, x: number, z: number, level: number, slack = 0): boolean {
  return (
    regionsOn(area, level).some(
      (r) =>
        x >= r.minX - slack && x <= r.maxX + slack && z >= r.minZ - slack && z <= r.maxZ + slack,
    ) || openGround(area, x, z, level, slack ? 0 : BODY_RADIUS)
  );
}

/**
 * A point is walkable on a floor if it is inside the bounds or one of the
 * floor's regions, and outside that floor's obstacles and holes. The stairs
 * themselves are always walkable (`tryMove` decides who may step onto them).
 */
export function isWalkable(area: AreaLayout, x: number, z: number, level = 0): boolean {
  if (level === ROOF_LEVEL) return Boolean(area.outdoors) && onRoof(x, z);
  if (stairsAt(area, x, z)) return true;
  if (!onGround(area, x, z, level)) return false;
  if (railingZones(area, level).some((r) => inRect(r, x, z))) return false;
  // Chip Downs' rails, out of doors.
  if (level === 0 && area.outdoors && onDownsRail(x, z)) return false;
  const near = solidsNear(area, x, z, level);
  return (
    near.circles.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r) &&
    near.boxes.every((b) => fromBox(b, x, z) >= SOLID_GAP)
  );
}

/** How close you can stand to a solid box: most of a body's width, so you can lean on a bar. */
export const SOLID_GAP = 0.42;

/** How far a point is from a box (0 inside it). */
const fromBox = (b: Rect, x: number, z: number) =>
  Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));

interface Near {
  circles: Circle[];
  boxes: Rect[];
}
const NOTHING: Near = { circles: [], boxes: [] };
/** The size of a square in the look-up of what's solid nearby. */
const SQUARE = 4;
const nearCache = new WeakMap<AreaLayout, Map<string, Near>>();

/**
 * Everything solid that could touch a point: there are hundreds of solid things in town, and
 * the server, the patrons' path-finding and every player's steps all ask.
 */
function solidsNear(area: AreaLayout, x: number, z: number, level: number): Near {
  let squares = nearCache.get(area);
  if (!squares) {
    nearCache.set(area, (squares = new Map()));
    const put = (lev: number, r: Rect, add: (n: Near) => void) => {
      for (let i = Math.floor(r.minX / SQUARE); i <= Math.floor(r.maxX / SQUARE); i++)
        for (let j = Math.floor(r.minZ / SQUARE); j <= Math.floor(r.maxZ / SQUARE); j++) {
          const key = `${lev},${i},${j}`;
          let n = squares!.get(key);
          if (!n) squares!.set(key, (n = { circles: [], boxes: [] }));
          add(n);
        }
    };
    for (const o of area.obstacles)
      put(levelOf(o), { minX: o.x - o.r, maxX: o.x + o.r, minZ: o.z - o.r, maxZ: o.z + o.r }, (n) =>
        n.circles.push(o),
      );
    for (const b of area.solids ?? [])
      put(levelOf(b), grow(b, SOLID_GAP, []), (n) => n.boxes.push(b));
  }
  return squares.get(`${level},${Math.floor(x / SQUARE)},${Math.floor(z / SQUARE)}`) ?? NOTHING;
}

/** The nearest point outside a solid box (and a body's width off it), from one too close. */
function outOfBox(b: Rect, x: number, z: number): { x: number; z: number } {
  const gap = SOLID_GAP + 1e-3;
  const cx = Math.min(b.maxX, Math.max(b.minX, x));
  const cz = Math.min(b.maxZ, Math.max(b.minZ, z));
  const d = Math.hypot(x - cx, z - cz);
  if (d > 1e-6) return { x: cx + ((x - cx) / d) * gap, z: cz + ((z - cz) / d) * gap };
  // Inside it: out by the nearest side.
  const sides = [x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z];
  const least = sides.indexOf(Math.min(...sides));
  if (least === 0) return { x: b.minX - gap, z };
  if (least === 1) return { x: b.maxX + gap, z };
  if (least === 2) return { x, z: b.minZ - gap };
  return { x, z: b.maxZ + gap };
}

/**
 * Half a critter's width. A player is a point to the movement rules, so
 * without this they could walk right up to a railing and half their body
 * would poke through it.
 */
export const BODY_RADIUS = 0.35;

/** Which side of a rectangle a flight of stairs opens onto at one of its ends. */
type Side = 'minX' | 'maxX' | 'minZ' | 'maxZ';
function endSide(s: Stairs, end: 'top' | 'bottom'): Side {
  const high = (end === 'top') === (s.ascends === 1);
  return s.axis === 'x' ? (high ? 'maxX' : 'minX') : high ? 'maxZ' : 'minZ';
}

/** A rectangle grown by `by` on every side but the open ones. */
function grow(r: Rect, by: number, open: Side[]): Rect {
  return {
    minX: r.minX - (open.includes('minX') ? 0 : by),
    maxX: r.maxX + (open.includes('maxX') ? 0 : by),
    minZ: r.minZ - (open.includes('minZ') ? 0 : by),
    maxZ: r.maxZ + (open.includes('maxZ') ? 0 : by),
  };
}

const zoneCache = new WeakMap<AreaLayout, Map<number, Rect[]>>();

/**
 * Railed-off ground on a floor, grown by a body's width: the floor's holes
 * (open where stairs arrive at the top), and the sides of stairs that start
 * on this floor (open at the bottom, where you step on).
 */
function railingZones(area: AreaLayout, level: number): Rect[] {
  let byLevel = zoneCache.get(area);
  if (!byLevel) zoneCache.set(area, (byLevel = new Map()));
  let zones = byLevel.get(level);
  if (zones) return zones;
  const floor = area.floors.find((f) => f.level === level);
  zones = [
    ...(floor?.holes ?? []).map((h) => {
      const arrivals = area.stairs
        .filter((s) => s.to === level && inRect(h, (s.minX + s.maxX) / 2, (s.minZ + s.maxZ) / 2))
        .map((s) => endSide(s, 'top'));
      return grow(h, BODY_RADIUS, arrivals);
    }),
    ...area.stairs
      .filter((s) => s.from === level)
      .map((s) => grow(s, BODY_RADIUS, [endSide(s, 'bottom')])),
  ];
  byLevel.set(level, zones);
  return zones;
}

/** Along-the-stairs and across-the-stairs coordinates of a point. */
function axes(s: Stairs, x: number, z: number): { along: number; across: number } {
  return s.axis === 'x' ? { along: x, across: z } : { along: z, across: x };
}

/**
 * Which open end of the stairs a step passes through, if any. Judged by where
 * the step crosses the end's line, not where it started, so a slightly diagonal
 * step onto the stairs counts even when the server only sees every few frames.
 */
function crossedEnd(
  s: Stairs,
  from: { x: number; z: number },
  to: { x: number; z: number },
): 'bottom' | 'top' | null {
  const a = axes(s, from.x, from.z);
  const b = axes(s, to.x, to.z);
  const [lo, hi, acrossLo, acrossHi] =
    s.axis === 'x' ? [s.minX, s.maxX, s.minZ, s.maxZ] : [s.minZ, s.maxZ, s.minX, s.maxX];
  const line = a.along < lo !== b.along < lo ? lo : a.along > hi !== b.along > hi ? hi : null;
  if (line === null) return null; // through a side, or not across an end at all
  const t = (line - a.along) / (b.along - a.along);
  const across = a.across + t * (b.across - a.across);
  if (across < acrossLo - 1e-9 || across > acrossHi + 1e-9) return null;
  return (line === hi) === (s.ascends === 1) ? 'top' : 'bottom';
}

/**
 * Validate one step from `from` to (x, z). Returns where you end up (with the
 * floor you're now on), or null if the step isn't allowed: into a wall or
 * obstacle, through a stair railing, or onto stairs from the wrong floor.
 */
export function tryMove(area: AreaLayout, from: Placement, x: number, z: number): Placement | null {
  if (from.level === ROOF_LEVEL)
    return area.outdoors && roofStep(from, x, z) ? { x, z, level: ROOF_LEVEL } : null;
  const was = stairsAt(area, from.x, from.z);
  const now = stairsAt(area, x, z);
  if (now) {
    // Keep a body's width from the railings along the sides of the stairs.
    const s = now.stairs;
    const across = s.axis === 'x' ? z : x;
    const [lo, hi] = s.axis === 'x' ? [s.minZ, s.maxZ] : [s.minX, s.maxX];
    if (across < lo + BODY_RADIUS || across > hi - BODY_RADIUS) return null;
    if (!was) {
      // Stepping on: only at the bottom from the lower floor, or the top from the upper one.
      const end = crossedEnd(now.stairs, from, { x, z });
      const ok =
        (end === 'bottom' && from.level === now.stairs.from) ||
        (end === 'top' && from.level === now.stairs.to);
      if (!ok) return null;
    } else if (was.stairs !== now.stairs) return null;
    return { x, z, level: levelOnStairs(now.stairs, now.progress) };
  }
  if (was) {
    // Stepping off: only past an end, onto that end's floor.
    const end = crossedEnd(was.stairs, from, { x, z });
    if (!end) return null;
    const level = end === 'top' ? was.stairs.to : was.stairs.from;
    return isWalkable(area, x, z, level) ? { x, z, level } : null;
  }
  if (!isWalkable(area, x, z, from.level) || throughWall(area, from, x, z)) return null;
  return { x, z, level: from.level };
}

/** How far apart `throughWall` checks points along a step. */
const WALL_SAMPLE = 0.25;
/** Leeway for a step that clips a corner between two regions (a wall is thicker than this). */
const CORNER_SLACK = 0.5;

/**
 * True if a step leaves the floor's walkable ground on the way, like hopping
 * through the wall between the casino and the street. The server only sees a
 * player every few frames, so a long step is checked along its whole length,
 * not just where it lands. A floor that's a single rectangle can't have this.
 */
function throughWall(area: AreaLayout, from: Placement, x: number, z: number): boolean {
  if (regionsOn(area, from.level).length < 2) return false;
  const length = Math.hypot(x - from.x, z - from.z);
  const samples = Math.floor(length / WALL_SAMPLE);
  for (let i = 1; i <= samples; i++) {
    const t = (i * WALL_SAMPLE) / length;
    const px = from.x + (x - from.x) * t;
    const pz = from.z + (z - from.z) * t;
    if (!onGround(area, px, pz, from.level, CORNER_SLACK)) return true;
    if (from.level === 0 && area.outdoors && onDownsRail(px, pz)) return true;
  }
  return false;
}

/** The furthest you go in one go (m): a longer step could land you past a lamp post, not at it. */
const STRIDE = 0.25;

/**
 * Move from (x, z) by (dx, dz), sliding along walls, obstacles and railings instead of
 * stopping dead. The result is always a legal step. (A long way, running on a slow computer
 * say, is taken a stride at a time, so you never hop over anything.)
 */
export function stepMovement(
  area: AreaLayout,
  x: number,
  z: number,
  dx: number,
  dz: number,
  level = 0,
): Placement {
  const strides = Math.max(1, Math.ceil(Math.hypot(dx, dz) / STRIDE));
  let at: Placement = { x, z, level };
  for (let i = 0; i < strides; i++)
    at = stride(area, at.x, at.z, dx / strides, dz / strides, at.level);
  return at;
}

function stride(
  area: AreaLayout,
  x: number,
  z: number,
  dx: number,
  dz: number,
  level = 0,
): Placement {
  const from = { x, z, level };
  let next = keepToGround(area, x + dx, z + dz, level);
  // Push out of any obstacle on this floor (a few passes handle overlapping circles).
  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    const near = solidsNear(area, next.x, next.z, level);
    for (const b of near.boxes) {
      if (fromBox(b, next.x, next.z) >= SOLID_GAP) continue;
      const out = outOfBox(b, next.x, next.z);
      next = keepToGround(area, out.x, out.z, level);
      pushed = true;
    }
    for (const o of near.circles) {
      const ox = next.x - o.x;
      const oz = next.z - o.z;
      const d = Math.hypot(ox, oz);
      if (d < o.r) {
        const nx = d > 1e-6 ? ox / d : 1;
        const nz = d > 1e-6 ? oz / d : 0;
        next = keepToGround(area, o.x + nx * (o.r + 1e-3), o.z + nz * (o.r + 1e-3), level);
        pushed = true;
      }
    }
    if (!pushed) break;
  }
  // Blocked (a railing, a hole, squeezed against a wall)? Try sliding along one axis.
  return (
    tryMove(area, from, next.x, next.z) ??
    tryMove(area, from, x + dx, z) ??
    tryMove(area, from, x, z + dz) ??
    from
  );
}
