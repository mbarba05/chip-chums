/**
 * The way along the streets from where you are to a waypoint, for the map to draw (and the
 * police to drive): onto the
 * nearest street, along whichever streets are shortest, and off at the nearest point to it.
 */
import { LANE_ROAD, MAIN_EAST, MAIN_WEST, ROAD, SIDE_STREETS } from './layout';

interface Point {
  x: number;
  z: number;
}

/** The middle of a street, from one end to the other. */
export interface StreetLine {
  along: 'x' | 'z';
  at: number;
  from: number;
  to: number;
}
export const STREET_LINES: StreetLine[] = [
  { along: 'x', at: (ROAD.minZ + ROAD.maxZ) / 2, from: MAIN_WEST, to: MAIN_EAST },
  ...SIDE_STREETS.map(({ along, at, from, to }) => ({ along, at, from, to })),
];
export const onLine = (l: StreetLine, t: number): Point =>
  l.along === 'x' ? { x: t, z: l.at } : { x: l.at, z: t };
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** A street stops at the edge of the one it runs into, so reach this much further for it. */
const REACH = LANE_ROAD / 2 + 1;

export interface Junction {
  at: Point;
  lines: [number, number];
}
/** Where streets meet. */
export const JUNCTIONS: Junction[] = STREET_LINES.flatMap((a, i) =>
  STREET_LINES.flatMap((b, j): Junction[] => {
    if (a.along !== 'x' || b.along !== 'z') return [];
    const meets =
      b.at > a.from - REACH && b.at < a.to + REACH && a.at > b.from - REACH && a.at < b.to + REACH;
    return meets ? [{ at: { x: b.at, z: a.at }, lines: [i, j] }] : [];
  }),
);

/** The nearest point on a street, and which. */
function nearestStreet(p: Point): { at: Point; line: number; far: number } {
  let best = { at: p, line: -1, far: Infinity };
  STREET_LINES.forEach((l, line) => {
    const at = onLine(l, Math.min(l.to, Math.max(l.from, l.along === 'x' ? p.x : p.z)));
    const far = gap(at, p);
    if (far < best.far) best = { at, line, far };
  });
  return best;
}

/** Closer than this, or if the streets are this much further, it's simply straight there. */
const STRAIGHT = 30;
const TOO_LONG = 3;

/** The corners of the way from `from` to `to`, both included. */
export function routeTo(from: Point, to: Point): Point[] {
  const direct = gap(from, to);
  if (direct < STRAIGHT) return [from, to];
  const start = nearestStreet(from);
  const end = nearestStreet(to);
  // Nodes: the junctions, then where you join the streets and where you leave them.
  const nodes = [...JUNCTIONS.map((j) => j.at), start.at, end.at];
  const lines = [...JUNCTIONS.map((j): number[] => j.lines), [start.line], [end.line]];
  const first = nodes.length - 2;
  const last = nodes.length - 1;
  const far = nodes.map(() => Infinity);
  const back = nodes.map(() => -1);
  const done = new Set<number>();
  far[first] = 0;
  while (done.size < nodes.length) {
    let n = -1;
    for (let i = 0; i < nodes.length; i++) if (!done.has(i) && (n < 0 || far[i]! < far[n]!)) n = i;
    if (far[n] === Infinity || n === last) break;
    done.add(n);
    for (let i = 0; i < nodes.length; i++) {
      if (done.has(i) || !lines[i]!.some((l) => lines[n]!.includes(l))) continue;
      const d = far[n]! + gap(nodes[n]!, nodes[i]!);
      if (d < far[i]!) [far[i], back[i]] = [d, n];
    }
  }
  if (far[last]! + start.far + end.far > direct * TOO_LONG + 60) return [from, to];
  const way: Point[] = [];
  for (let n = last; n >= 0; n = back[n]!) way.unshift(nodes[n]!);
  // Dropping corners that aren't: the same spot twice, or partway along a straight.
  return [from, ...way, to].filter((p, i, all) => {
    const a = all[i - 1];
    const b = all[i + 1];
    if (!a || !b) return true;
    return gap(a, p) + gap(p, b) - gap(a, b) > 0.05;
  });
}

let spots: Point[] | null = null;
/** Spots along the middle of every street, a car's length or few apart. */
export function streetSpots(): readonly Point[] {
  return (spots ??= STREET_LINES.flatMap((l) => {
    const n = Math.floor((l.to - l.from) / 12);
    return Array.from({ length: n }, (_, i) => onLine(l, l.from + 6 + i * 12));
  }));
}

/** How long a way is. */
export const wayLength = (way: readonly Point[]): number =>
  way.reduce((sum, p, i) => sum + (i ? gap(way[i - 1]!, p) : 0), 0);
