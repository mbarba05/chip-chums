/**
 * Generic "walk up and press E" interaction points.
 *
 * Anything in the world can register one: game tables today; job stations,
 * shop counters and doors to other areas later (see docs/FUTURE.md). The
 * system only knows positions, radii and labels, never what the action does.
 */
import { levelOf, type AreaLayout } from '@chip-chums/shared';
import { formatStakes } from './casino';

export interface InteractionPoint {
  id: string;
  x: number;
  z: number;
  radius: number;
  /** Verb phrase shown in the prompt, e.g. "sit at Blackjack". */
  label: string;
  /** Optional smaller line, e.g. the stakes. */
  detail?: string;
  /** What kind of thing this is, for routing the action. */
  kind: 'table' | 'cashier' | 'bar' | 'seat';
  /** Which floor it's on. */
  level: number;
}

/** The closest point the player is within range of, on their floor, if any. */
export function findNearest(
  points: readonly InteractionPoint[],
  x: number,
  z: number,
  level = 0,
): InteractionPoint | undefined {
  let best: InteractionPoint | undefined;
  let bestDist = Infinity;
  for (const p of points) {
    if (p.level !== level) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d <= p.radius && d < bestDist) {
      best = p;
      bestDist = d;
    }
  }
  return best;
}

/** Interaction points for every table in an area. */
export function tableInteractions(area: AreaLayout): InteractionPoint[] {
  return area.tables.map((t) => ({
    id: t.id,
    x: t.x,
    z: t.z,
    // A little inside the server's radius, so a prompt we show is always accepted.
    radius: t.interactRadius - 0.3,
    label: t.game === 'slots' ? `play ${t.name}` : `sit at ${t.name}`,
    detail: formatStakes(t),
    kind: 'table',
    level: levelOf(t),
  }));
}

/** Interaction points for stations (the cashier, and later job stations and shops). */
export function stationInteractions(area: AreaLayout): InteractionPoint[] {
  return area.stations.map((s) => ({
    id: s.id,
    x: s.x,
    z: s.z,
    radius: s.interactRadius - 0.3,
    label: s.kind === 'bar' ? 'order a drink' : `talk to the ${s.name}`,
    detail: s.kind === 'bar' ? 'Drinks are paid in cash' : 'Trade cash ⇄ chips',
    kind: s.kind,
    level: levelOf(s),
  }));
}

/**
 * Bar stools and couches. Stools get a small radius, so standing at the
 * counter between them still offers "order a drink".
 */
export function seatInteractions(area: AreaLayout): InteractionPoint[] {
  return area.seats.map((s) => ({
    id: s.id,
    x: s.x,
    z: s.z,
    radius: s.kind === 'stool' ? 1.3 : 1.8,
    label: s.kind === 'stool' ? 'sit on the bar stool' : 'sit on the couch',
    kind: 'seat',
    level: levelOf(s),
  }));
}

/** Everything you can walk up to in an area. */
export function areaInteractions(area: AreaLayout): InteractionPoint[] {
  return [...tableInteractions(area), ...stationInteractions(area), ...seatInteractions(area)];
}
