/**
 * Generic "walk up and press E" interaction points.
 *
 * Anything in the world can register one: game tables today; job stations,
 * shop counters and doors to other areas later (see docs/FUTURE.md). The
 * system only knows positions, radii and labels, never what the action does.
 */
import {
  isWalkable,
  levelOf,
  type AreaLayout,
  type StationLayout,
  PIER_STALL,
  SHAKE_HEALTH,
  SHAKE_PRICE,
} from '@chip-chums/shared';
import { formatStakes } from './casino';

export interface InteractionPoint {
  /** The key to press, if not E. */
  key?: string;
  id: string;
  x: number;
  z: number;
  radius: number;
  /** Verb phrase shown in the prompt, e.g. "sit at Blackjack". */
  label: string;
  /** Optional smaller line, e.g. the stakes. */
  detail?: string;
  /** What kind of thing this is, for routing the action. */
  kind:
    | 'table'
    | 'cashier'
    | 'bar'
    | 'salon'
    | 'tailor'
    | 'mart'
    | 'dealership'
    | 'food'
    | 'jobs'
    | 'sportsbook'
    | 'car'
    | 'aircraft'
    | 'boat'
    | 'edge'
    | 'ladder'
    | 'seat'
    | 'tv'
    | 'heart'
    | 'mail'
    | 'move'
    | 'range'
    | 'ride'
    | 'rings'
    | 'guns'
    | 'paint'
    | 'gym'
    | 'workout'
    | 'home'
    | 'bank'
    | 'slick'
    | 'vault';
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
    label:
      t.game === 'slots'
        ? `play ${t.name}`
        : t.game === 'wheel'
          ? `spin the ${t.name}`
          : t.game === 'plinko'
            ? `play ${t.name}`
            : `sit at ${t.name}`,
    detail: formatStakes(t),
    kind: 'table',
    level: levelOf(t),
  }));
}

const STATION_TEXT: Record<
  StationLayout['kind'],
  { label: (name: string) => string; detail: string }
> = {
  cashier: { label: (name) => `talk to the ${name}`, detail: 'Trade cash ⇄ chips' },
  bar: { label: () => 'order a drink', detail: 'Drinks are paid in cash' },
  salon: {
    label: () => 'get a new hairstyle',
    detail: 'Critter Cuts · hair, beards & fur dye · paid in cash',
  },
  tailor: {
    label: () => 'shop for clothes',
    detail: 'Threads · tops, hats & glasses · paid in cash',
  },
  dealership: { label: (name) => `talk to ${name}`, detail: 'Chip Motors · paid in cash' },
  gym: {
    label: () => 'buy a protein shake',
    detail: `Paw Power Gym · +${SHAKE_HEALTH} health · ${SHAKE_PRICE} cash`,
  },
  bank: {
    label: () => 'talk to the teller',
    detail: 'Acorn Bank · your nuts are safe with us',
  },
  mart: {
    label: () => 'shop at the Corner Mart',
    detail: 'Snacks · caps & shades · scratch-off tickets · paid in cash',
  },
  sportsbook: {
    label: () => 'bet on real NFL games',
    detail: 'Sportsbook · straight bets and parlays · paid in chips',
  },
  jobs: {
    label: () => 'look at the job board',
    detail: 'Pick a job, switch, or clock off · paid in cash',
  },
  food: {
    label: (name) => `order at ${name}`,
    detail: 'Food court · paid in cash · food sobers you up',
  },
};

/** Interaction points for stations (the cashier, and later job stations and shops). */
export function stationInteractions(area: AreaLayout): InteractionPoint[] {
  return area.stations.map((s) => ({
    id: s.id,
    x: s.x,
    z: s.z,
    radius: s.interactRadius - 0.3,
    label: STATION_TEXT[s.kind].label(s.name),
    detail:
      s.id === `food-${PIER_STALL.id}`
        ? 'Cones and pops · paid in cash'
        : STATION_TEXT[s.kind].detail,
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
    label: `sit on the ${s.kind === 'stool' ? 'bar stool' : s.kind === 'log' ? 'log bench' : s.kind}`,
    kind: 'seat',
    level: levelOf(s),
  }));
}

/**
 * The TVs: walk up to one and press E to change its channel. The spot is the
 * first open stretch of floor straight out in front of the screen (past any
 * counter or couch right under it), so it's easy to reach.
 */
export function tvInteractions(area: AreaLayout): InteractionPoint[] {
  return area.tvs.flatMap((tv) => {
    const level = levelOf(tv);
    const at = (d: number) => ({
      x: tv.x + Math.sin(tv.rotY) * d,
      z: tv.z + Math.cos(tv.rotY) * d,
    });
    const open = (d: number) => {
      const p = at(d);
      return isWalkable(area, p.x, p.z, level);
    };
    // Not where you'd order a drink, talk to the cashier or sit on a stool.
    const busy = (d: number) => {
      const p = at(d);
      return (
        area.stations.some(
          (st) =>
            levelOf(st) === level && Math.hypot(st.x - p.x, st.z - p.z) < st.interactRadius + 1.5,
        ) ||
        area.seats.some(
          (st) =>
            st.kind === 'stool' && levelOf(st) === level && Math.hypot(st.x - p.x, st.z - p.z) < 3,
        )
      );
    };
    for (let d = 1.6; d <= 7; d += 0.2) {
      // Open here and for a good stride further out: not a squeeze behind furniture.
      if (busy(d) || ![0, 0.5, 1, 1.5].every((extra) => open(d + extra))) continue;
      const { x, z } = at(d);
      return [
        { id: tv.id, x, z, radius: 1.8, label: 'change the channel', kind: 'tv' as const, level },
      ];
    }
    return [];
  });
}

/** Everything you can walk up to in an area. */
export function areaInteractions(area: AreaLayout): InteractionPoint[] {
  return [
    ...tableInteractions(area),
    ...stationInteractions(area),
    ...seatInteractions(area),
    ...tvInteractions(area),
  ];
}
