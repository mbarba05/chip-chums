/**
 * The lanes the town's traffic drives in: on the right of every street, round the corners
 * where streets meet, and about-turn at a dead end. A route is a string of points about a
 * meter apart, made up a street at a time as a car goes along (the server's traffic.ts
 * drives it).
 */
import { LANE_ROAD, type SignalCrossing } from './layout';
import { JUNCTIONS, STREET_LINES, onLine } from './routes';
import { signalsAt } from './signals';

/** Where streets meet: all the ones that meet there together (a crossroads is one place). */
const CROSSINGS = [...new Set(JUNCTIONS.map((j) => `${j.at.x},${j.at.z}`))].map((key) => {
  const here = JUNCTIONS.filter((j) => `${j.at.x},${j.at.z}` === key);
  const { at } = here[0]!;
  const lights = signalsAt(at.x, at.z);
  return { at, lines: [...new Set(here.flatMap((j) => j.lines))], lights };
});

/** How far right of the middle of the street they drive (m): clear of cars at the curb. */
export const LANE_OFFSET = 2.6;
/** A junction's middle: cars wait this far short of it, and are clear of it this far past (m). */
export const JUNCTION_REACH = LANE_ROAD / 2 + 2;
/** They turn round this far short of a dead end (m). */
const TURN_ROUND = 9;
/** A street going on for less than this past a junction isn't worth turning into (m). */
const STUB = 30;

/** Heading along a street: which, which way, and how far along it you've got. */
export interface LaneSpot {
  line: number;
  dir: 1 | -1;
  t: number;
}
export interface LanePoint {
  x: number;
  z: number;
  /** Take it slowly here: it's a bend. */
  bend?: boolean;
}
export interface LaneJunction {
  id: number;
  from: number;
  to: number;
  /** Its traffic lights, if it has any, and which way you come up to them. */
  lights: SignalCrossing | null;
  along: 'x' | 'z';
  dir: 1 | -1;
  /** Which way they turn there, if they do (left's across what's coming the other way). */
  turn: 'left' | 'right' | null;
}
export interface LaneStretch {
  points: LanePoint[];
  /** The junction it goes through, and the points it's in it for. */
  junction: LaneJunction | null;
  /** Where it leaves you. */
  end: LaneSpot;
}

/** A spot in a lane, `right` of the middle of the street. */
export function lanePoint({ line, dir, t }: LaneSpot, right = LANE_OFFSET): LanePoint {
  const l = STREET_LINES[line]!;
  const p = onLine(l, t);
  // Right of (fx, fz) is (-fz, fx).
  return l.along === 'x' ? { x: p.x, z: p.z + dir * right } : { x: p.x - dir * right, z: p.z };
}
export const laneHeading = ({ line, dir }: LaneSpot): number =>
  STREET_LINES[line]!.along === 'x' ? (dir * Math.PI) / 2 : dir > 0 ? 0 : Math.PI;

/** How far along a street a junction is. */
const along = (line: number, junction: number) => {
  const { at } = CROSSINGS[junction]!;
  return STREET_LINES[line]!.along === 'x' ? at.x : at.z;
};
/** The next junction this way, if there is one. */
function nextJunction({ line, dir, t }: LaneSpot): number | null {
  let best: number | null = null;
  CROSSINGS.forEach((j, id) => {
    if (!j.lines.includes(line)) return;
    const far = (along(line, id) - t) * dir;
    if (far > JUNCTION_REACH && (best === null || far < (along(line, best) - t) * dir)) best = id;
  });
  return best;
}
const roadLeft = ({ line, dir, t }: LaneSpot) => {
  const l = STREET_LINES[line]!;
  return dir > 0 ? l.to - t : t - l.from;
};

/** The ways out of a junction, coming in along `from`, and how much each is worth taking. */
export function waysOut(from: LaneSpot, junction: number): Array<{ to: LaneSpot; worth: number }> {
  return CROSSINGS[junction]!.lines.flatMap((line) =>
    ([1, -1] as const).flatMap((dir) => {
      if (line === from.line && dir !== from.dir) return [];
      const to = { line, dir, t: along(line, junction) + dir * JUNCTION_REACH };
      if (roadLeft(to) < STUB) return [];
      // Main Street's where everybody is; other dead ends are hardly worth it.
      const worth = line === 0 ? 2 : nextJunction(to) === null ? 0.25 : 1;
      return [{ to, worth }];
    }),
  );
}

const straight = (a: LanePoint, b: LanePoint): LanePoint[] => {
  const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z)));
  return Array.from({ length: n }, (_, i) => ({
    x: a.x + ((b.x - a.x) * i) / n,
    z: a.z + ((b.z - a.z) * i) / n,
  }));
};

/**
 * On from here: up the street and through the next junction, or round at the end of it.
 * `liking`: how much more a driver fancies one way out than another.
 */
export function driveOn(
  from: LaneSpot,
  random: () => number,
  liking: (to: LaneSpot) => number = () => 1,
): LaneStretch {
  const l = STREET_LINES[from.line]!;
  const start = lanePoint(from);
  const id = nextJunction(from);
  const ways = (id === null ? [] : waysOut(from, id)).map(({ to, worth }) => ({
    to,
    worth: worth * liking(to),
  }));
  if (id === null || !ways.length) {
    const t = (from.dir > 0 ? l.to : l.from) - from.dir * TURN_ROUND;
    const points = straight(start, lanePoint({ ...from, t }));
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const turn = (i / steps) * Math.PI;
      const at = { ...from, t: t + from.dir * 4 * Math.sin(turn) };
      points.push({ ...lanePoint(at, LANE_OFFSET * Math.cos(turn)), bend: true });
    }
    return { points, junction: null, end: { line: from.line, dir: from.dir > 0 ? -1 : 1, t } };
  }
  let pick = random() * ways.reduce((sum, w) => sum + w.worth, 0);
  const { to } = ways.find((w) => (pick -= w.worth) < 0) ?? ways[0]!;
  const into = { ...from, t: along(from.line, id) - from.dir * JUNCTION_REACH };
  const [a, b] = [lanePoint(into), lanePoint(to)];
  const points = straight(start, a);
  const entry = points.length;
  if (laneHeading(to) === laneHeading(from)) points.push(...straight(a, b));
  else {
    // Round the corner where the two lanes cross.
    const c = l.along === 'x' ? { x: b.x, z: a.z } : { x: a.x, z: b.z };
    const steps = Math.round(Math.hypot(b.x - a.x, b.z - a.z));
    for (let i = 0; i < steps; i++) {
      const k = i / steps;
      const mix = (p: number, q: number, r: number) =>
        p * (1 - k) ** 2 + 2 * q * k * (1 - k) + r * k ** 2;
      points.push({ x: mix(a.x, c.x, b.x), z: mix(a.z, c.z, b.z), bend: true });
    }
  }
  const { lights } = CROSSINGS[id]!;
  // Left of (fx, fz) is (fz, -fx).
  const turned = STREET_LINES[to.line]!.along !== l.along;
  const left = l.along === 'x' ? to.dir === -from.dir : to.dir === from.dir;
  return {
    points,
    junction: {
      id,
      from: entry,
      to: points.length,
      lights,
      along: l.along,
      dir: from.dir,
      turn: !turned ? null : left ? 'left' : 'right',
    },
    end: to,
  };
}

let spots: LaneSpot[] | null = null;
/** Places all over town for a car to set off from: in a lane, well clear of any junction. */
export function laneSpots(): readonly LaneSpot[] {
  return (spots ??= STREET_LINES.flatMap((l, line) => {
    const out: LaneSpot[] = [];
    for (let t = l.from + 14; t < l.to - 14; t += 10)
      if (!CROSSINGS.some((j, id) => j.lines.includes(line) && Math.abs(along(line, id) - t) < 16))
        for (const dir of [1, -1] as const) out.push({ line, dir, t });
    return out;
  }));
}
