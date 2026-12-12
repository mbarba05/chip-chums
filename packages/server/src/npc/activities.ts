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

/**
 * The next point to walk toward on the way to `target`: the target itself on
 * the same floor, otherwise the near end of the stairs, then the far end.
 * Straight lines between these work because the stairs' ends are open floor.
 */
export function nextWaypoint(
  layout: AreaLayout,
  at: Placement,
  target: Placement,
): { x: number; z: number } | null {
  const on = stairsAt(layout, at.x, at.z);
  if (on) return stairsEnd(on.stairs, target.level === on.stairs.to ? 'top' : 'bottom');
  if (at.level === target.level) return target;
  const stairs = layout.stairs.find(
    (s) =>
      (s.from === at.level && s.to === target.level) ||
      (s.to === at.level && s.from === target.level),
  );
  if (!stairs) return null; // no way there
  const near = stairsEnd(stairs, at.level === stairs.from ? 'bottom' : 'top');
  const far = stairsEnd(stairs, at.level === stairs.from ? 'top' : 'bottom');
  // Close to the near end (which reaches onto the first step): walk straight up or down.
  return Math.hypot(at.x - near.x, at.z - near.z) < 1 ? far : near;
}
