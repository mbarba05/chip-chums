/**
 * What NPC patrons do when they aren't gambling. Kept pure (no sessions, no
 * timers) so the choices can be tested on their own.
 */
import {
  SEAT_REACH,
  isWalkable,
  levelOf,
  stairsAt,
  type AreaLayout,
  type DrinkId,
  type LoungeSeat,
  type Placement,
  type Stairs,
} from '@chip-chums/shared';
import { clearLine, findPath } from './pathfinding';

type Point = { x: number; z: number };
import type { Random } from './strategy';

export type Activity = 'table' | 'bar' | 'couch' | 'watch' | 'mingle' | 'wander';

/**
 * How often each activity is picked. About half the crowd heads for a table;
 * the rest drink, watch TV, chat or stroll, so the room looks busy everywhere.
 */
export const ACTIVITY_WEIGHTS: Record<Activity, number> = {
  table: 0.45,
  bar: 0.15,
  couch: 0.1,
  watch: 0.1,
  mingle: 0.12,
  wander: 0.08,
};

export function pickActivity(random: Random): Activity {
  let r = random();
  for (const [activity, weight] of Object.entries(ACTIVITY_WEIGHTS) as [Activity, number][]) {
    if ((r -= weight) < 0) return activity;
  }
  return 'wander';
}

/** NPCs order these: two drinks a visit at most, and only while they're still fairly sober. */
export const NPC_DRINKS: DrinkId[] = ['beer', 'beer', 'wine', 'cocktail'];
export const NPC_MAX_DRINKS = 2;
/** An NPC won't order another drink above this tipsiness (0–100; naps happen at 100). */
export const NPC_DRINK_LIMIT = 40;
/** Cash an NPC carries for the bar (its own, not taken from anyone). */
export const NPC_CASH = 200;

/** Small talk, said now and then while mingling. Original lines. */
export const CHAT_LINES = [
  'This place is hopping tonight!',
  'Anyone seen my lucky chip?',
  'One more hand, then I’m done. Probably.',
  'The bartender makes a mean cocktail.',
  'Did you catch that jackpot earlier?',
  'Ooh, I like your outfit!',
  'I keep betting on red. Red keeps ignoring me.',
  'Have you watched Space Bunnies? So good.',
  'I’m on a winning streak! (Of one.)',
  'Should we hit the roulette wheel?',
];

/**
 * NPCs leave at least one seat of each kind free, so a real player can
 * always grab a stool or a spot on the couch.
 */
export function npcMayTakeSeat(
  layout: AreaLayout,
  seat: LoungeSeat,
  occupiedByNpc: ReadonlySet<string>,
  taken: (seatId: string) => boolean,
): boolean {
  if (taken(seat.id)) return false;
  const ofKind = layout.seats.filter((s) => s.kind === seat.kind);
  const npcs = ofKind.filter((s) => occupiedByNpc.has(s.id)).length;
  return npcs + 1 <= ofKind.length - 1;
}

/**
 * Where to stand before sitting on a seat: behind it (on the side away from
 * where it faces), or the closest open spot within reach.
 */
export function seatApproach(
  layout: AreaLayout,
  seat: LoungeSeat,
  from: { x: number; z: number },
): { x: number; z: number } | null {
  const level = levelOf(seat);
  const back = { x: seat.x - Math.sin(seat.rotY) * 1.2, z: seat.z - Math.cos(seat.rotY) * 1.2 };
  if (isWalkable(layout, back.x, back.z, level)) return back;
  const r = SEAT_REACH - 0.5;
  let best: { x: number; z: number } | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const p = { x: seat.x + Math.cos(a) * r, z: seat.z + Math.sin(a) * r };
    if (!isWalkable(layout, p.x, p.z, level)) continue;
    const d = Math.hypot(p.x - from.x, p.z - from.z);
    if (d < bestDist) [best, bestDist] = [p, d];
  }
  return best;
}

/** A spot just off one end of the stairs, in line with them. */
export function stairsEnd(s: Stairs, end: 'bottom' | 'top', gap = 0.7): { x: number; z: number } {
  const atMax = (end === 'top') === (s.ascends === 1);
  if (s.axis === 'x') return { x: atMax ? s.maxX + gap : s.minX - gap, z: (s.minZ + s.maxZ) / 2 };
  return { x: (s.minX + s.maxX) / 2, z: atMax ? s.maxZ + gap : s.minZ - gap };
}

/** How far right of the middle patrons keep on the stairs, so those going up and down pass. */
const STAIR_LANE = 0.6;

/** One end of the stairs, on the right-hand side for someone heading for their `toward` end. */
export function stairLane(s: Stairs, end: 'bottom' | 'top', toward: 'bottom' | 'top') {
  const at = stairsEnd(s, end);
  const heading = (toward === 'top') === (s.ascends === 1) ? 1 : -1;
  if (s.axis === 'x') at.z += heading * STAIR_LANE;
  else at.x -= heading * STAIR_LANE;
  return at;
}

/** A planned walk: the goal it was planned for, and the points still to walk through. */
export interface Route {
  goal: { x: number; z: number } | null;
  level: number;
  points: Array<{ x: number; z: number }>;
  /** Coming off the stairs: the spot to reach before turning, clear of the steps. */
  off?: { x: number; z: number } | null;
  /** At the end of the stairs and setting off along them. */
  climbing?: boolean;
}

/** A fresh, empty route (planned on first use). */
export const newRoute = (): Route => ({ goal: null, level: -1, points: [] });

/**
 * The next point to walk toward on the way to `target`. On the target's
 * floor that's along a path to the target (around tables, through doorways);
 * on another floor, along a path to the near end of the stairs, then straight
 * up or down them. The route is planned once per goal and kept in `route`.
 * Returns `target` itself (the same object) once it's the next point.
 */
export function nextWaypoint(
  layout: AreaLayout,
  at: Placement,
  target: Placement,
  route: Route = newRoute(),
): { x: number; z: number } | null {
  const on = stairsAt(layout, at.x, at.z);
  if (on) {
    const end = target.level === on.stairs.to ? 'top' : 'bottom';
    // (Whatever was planned from before the stairs is out of date after them.)
    route.goal = null;
    route.climbing = false;
    return (route.off = stairLane(on.stairs, end, end));
  }
  if (route.off) {
    const d = Math.hypot(route.off.x - at.x, route.off.z - at.z);
    if (d > 0.35 && d < 1.2) return route.off;
    route.off = null;
  }
  const leg = sameFloorGoal(layout, at, target, route);
  if (!leg) return null;
  // At the foot (or head) of the stairs: straight up or down them, no planning.
  if (leg.climb) return leg.goal;
  const { goal } = leg;
  const sameGoal =
    route.goal &&
    route.level === at.level &&
    Math.hypot(route.goal.x - goal.x, route.goal.z - goal.z) < 1e-6;
  if (!sameGoal) {
    route.goal = goal;
    route.level = at.level;
    route.points = findPath(layout, at.level, at, goal) ?? [goal];
    // End on the goal object itself, so callers can tell the last leg by identity.
    route.points[route.points.length - 1] = goal;
  }
  // On to the next point once it's reached, or a little early if nothing's in the way of
  // cutting the corner.
  while (route.points.length > 1) {
    const [next, after] = route.points as [Point, Point];
    const d = Math.hypot(next.x - at.x, next.z - at.z);
    if (d > 0.1 && !(d < 0.45 && clearLine(layout, at.level, at, after))) break;
    route.points.shift();
  }
  return route.points[0]!;
}

/**
 * Where to head next: the target on its own floor, or the near end of the
 * stairs toward it; at the near end, the far end (`climb`: straight over the
 * steps).
 */
function sameFloorGoal(
  layout: AreaLayout,
  at: Placement,
  target: Placement,
  route: Route,
): { goal: { x: number; z: number }; climb: boolean } | null {
  if (at.level === target.level) return { goal: target, climb: false };
  const stairs = layout.stairs.find(
    (s) =>
      (s.from === at.level && s.to === target.level) ||
      (s.to === at.level && s.from === target.level),
  );
  if (!stairs) return null; // no way there
  const [here, there] =
    at.level === stairs.from ? (['bottom', 'top'] as const) : (['top', 'bottom'] as const);
  const near = stairLane(stairs, here, there);
  const far = stairLane(stairs, there, there);
  // At the near end, and between the banisters (not round the side of them): straight up or down.
  const across = stairs.axis === 'x' ? 'z' : 'x';
  const [lo, hi] = across === 'z' ? [stairs.minZ, stairs.maxZ] : [stairs.minX, stairs.maxX];
  const between = at[across] > lo + 0.5 && at[across] < hi - 0.5;
  // (Once setting off, no turning back for the exact spot.)
  const d = Math.hypot(at.x - near.x, at.z - near.z);
  route.climbing = between && d < (route.climbing ? 1.4 : 0.4);
  return route.climbing ? { goal: far, climb: true } : { goal: near, climb: false };
}
