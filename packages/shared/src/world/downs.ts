/**
 * Chip Downs: the horse track out the back of the casino, where the race book's
 * races are run for real. A door in the ground floor's back wall, past the
 * cashier, opens onto a fenced lot behind the building: a dirt oval, a grandstand
 * along the home straight with its back to the casino, a barn the horses walk out
 * of before each race and back into after, and a tote board in the infield.
 *
 * Nothing here is sent over the wire. A race's runners come from its number
 * (horses.fieldFor) and how it goes from its seed, revealed as the gates open
 * (horses.runRace), so every screen works out where each horse is from the
 * clock alone: the same race the TVs inside are showing, at the same moment.
 *
 * Each race's slot (horses.RACE_CYCLE_MS) goes: the field walks out of the barn
 * onto the track and back along the home straight to the gate; the gates open
 * and they run one lap, finishing where they started; then they pull up, walk
 * on round the first turn and back into the barn as the next field comes out.
 */
import { BETTING_MS, RACE_CYCLE_MS, RACE_OVER_MS, progress, type RaceRun } from '../horses/horses';
import type { Circle, Rect } from './layout';
import type { Grandstand } from './speedway';

/** The oval's center line: two straights joined by half circles. */
export const DOWNS_TRACK = {
  /** The infield's middle: behind the casino, a little west so the back door clears the stand. */
  x: -6,
  z: -48,
  /** Half the length of each straight (they run along x). */
  halfStraight: 18,
  /** The turns' radius, to the center line. */
  radius: 12,
  /** The dirt's width. */
  width: 8,
  /** Where the start (and finish) line crosses the home straight, the north one. */
  finishX: -10,
} as const;

const T = DOWNS_TRACK;
const TURN = Math.PI * T.radius;
/** One lap: from the line west along the home straight, round, and back to the line. */
const LEGS = [
  T.finishX - (T.x - T.halfStraight),
  TURN,
  2 * T.halfStraight,
  TURN,
  T.x + T.halfStraight - T.finishX,
];
export const DOWNS_LAP = LEGS.reduce((a, b) => a + b, 0);

/** The fenced lot: walkable all over, the track and infield too. Its north fence is behind the casino. */
export const CHIP_DOWNS: Rect = { minX: T.x - 37, maxX: T.x + 37, minZ: T.z - 20, maxZ: T.z + 28 };
/**
 * The casino's back door: in the ground floor's back wall, in the corner past the cashier
 * (the lounge, the stairs and the bar have the rest of that wall). Along x, like the front
 * door. CASINO_BACK is the main room's back edge (its bounds' minZ; the wall stands behind it).
 */
export const DOWNS_DOOR = { x: 15.6, width: 3.4 };
export const CASINO_BACK = -14;
/** The walk from inside the back door, out through it and across to the lot. */
export const DOWNS_PATH: Rect = {
  minX: DOWNS_DOOR.x - DOWNS_DOOR.width / 2 + 0.6,
  maxX: DOWNS_DOOR.x + DOWNS_DOOR.width / 2 - 0.6,
  minZ: CHIP_DOWNS.maxZ - 1,
  maxZ: CASINO_BACK + 1,
};
/** The barn, just outside the lot's west fence; its door faces the track's west turn. */
export const DOWNS_BARN = {
  minX: T.x - 45,
  maxX: T.x - 37,
  minZ: T.z - 6,
  maxZ: T.z + 6,
  doorZ: T.z,
};
/**
 * The tote board in the infield, facing the grandstand (east of where the starting gate is
 * rolled to during a race): its posts are solid.
 */
/**
 * The betting window at the track: an open booth just inside the lot, right of the path
 * in from the casino's back door. Its counter faces north (you stand on the path side,
 * looking over it at the track). It takes bets on the same races as the race book.
 */
export const DOWNS_WINDOW = { x: T.x + 29, z: CHIP_DOWNS.maxZ - 4.5 };
/** The window's counter: solid. */
export const DOWNS_WINDOW_OBSTACLES: Circle[] = [-2, 0, 2].map((dx) => ({
  x: DOWNS_WINDOW.x + dx,
  z: DOWNS_WINDOW.z,
  r: 1,
}));

/** The tote board; its two legs stand behind it (postBack: how far), not through its screen. */
export const DOWNS_BOARD = {
  x: T.x + 11,
  z: T.z + 1,
  width: 11,
  height: 5,
  lift: 2.4,
  postBack: 0.5,
};
export const DOWNS_OBSTACLES: Circle[] = [-1, 1].map((side) => ({
  x: DOWNS_BOARD.x + side * (DOWNS_BOARD.width / 2 - 1),
  z: DOWNS_BOARD.z - DOWNS_BOARD.postBack,
  r: 0.5,
}));

/** A pond in the infield, clear of where the starting gate is rolled to. */
export const DOWNS_POND: Circle = { x: T.x - 14, z: T.z, r: 3.4 };

/**
 * The grandstand along the home straight, behind the outside rail, looking south over it.
 * Centered on the track, so the finish post (on the line) is off to one side of the middle.
 */
export const DOWNS_STAND: Grandstand = {
  id: 'downs',
  track: 'downs',
  faces: 'south',
  from: T.x - 18,
  to: T.x + 18,
  front: T.z + T.radius + T.width / 2 + 2,
  rows: 6,
  style: 'bleachers',
};

export interface TrackPoint {
  x: number;
  z: number;
  /** Facing (sin, cos), along the track in the racing direction. */
  rotY: number;
}

/**
 * A point on the track, `s` meters round from the line (any s: it wraps), `off` meters
 * out from the center line (negative: toward the inside rail).
 */
export function downsPoint(s: number, off = 0): TrackPoint {
  let d = ((s % DOWNS_LAP) + DOWNS_LAP) % DOWNS_LAP;
  const west = T.x - T.halfStraight;
  const east = T.x + T.halfStraight;
  const north = T.z + T.radius;
  const south = T.z - T.radius;
  // The home straight, heading west.
  if (d <= LEGS[0]!) return { x: T.finishX - d, z: north + off, rotY: -Math.PI / 2 };
  d -= LEGS[0]!;
  // The west turn, from its north end round to its south.
  if (d <= TURN) {
    const a = d / T.radius;
    const r = T.radius + off;
    return { x: west - Math.sin(a) * r, z: T.z + Math.cos(a) * r, rotY: -Math.PI / 2 - a };
  }
  d -= TURN;
  // The back straight, heading east.
  if (d <= LEGS[2]!) return { x: west + d, z: south - off, rotY: Math.PI / 2 };
  d -= LEGS[2]!;
  // The east turn, from its south end round to its north.
  if (d <= TURN) {
    const a = d / T.radius;
    const r = T.radius + off;
    return { x: east + Math.sin(a) * r, z: T.z - Math.cos(a) * r, rotY: Math.PI / 2 - a };
  }
  d -= TURN;
  return { x: east - d, z: north + off, rotY: -Math.PI / 2 };
}

/**
 * The white rails either side of the dirt: how far out from the center line (negative:
 * the inside one), and the gaps in them. The inside rail is open either side of the line,
 * where the starting gate rolls through; the outside one where the barn's path joins.
 */
export const DOWNS_RAILS = {
  inner: -T.width / 2 - 0.3,
  outer: T.width / 2 + 0.3,
  /** Half the inside rail's gap, along the home straight. */
  gateGap: 2.8,
  /** Half the outside rail's gap, round the west turn. */
  barnGap: 2.4,
} as const;
/** Striped poles round the inside of the track, marking the quarters of the lap. */
export const DOWNS_POLES: Circle[] = [0.25, 0.5, 0.75].map((q) => {
  const { x, z } = downsPoint(q * DOWNS_LAP, DOWNS_RAILS.inner - 0.7);
  return { x, z, r: 0.6 };
});
/** The finish gantry's post, by the outside rail. */
export const DOWNS_FINISH: Circle = (() => {
  const { x, z } = downsPoint(0, DOWNS_RAILS.outer + 0.3);
  return { x, z, r: 0.6 };
})();
/** Floodlights, outside the fence at the lot's corners. */
export const DOWNS_FLOODLIGHTS = [
  { x: CHIP_DOWNS.minX - 2.5, z: CHIP_DOWNS.minZ - 2.5 },
  { x: CHIP_DOWNS.maxX + 2.5, z: CHIP_DOWNS.minZ - 2.5 },
  { x: CHIP_DOWNS.minX - 2.5, z: CHIP_DOWNS.maxZ - 6 },
  { x: CHIP_DOWNS.maxX + 2.5, z: CHIP_DOWNS.maxZ - 6 },
];
/** Trees round the outside of the fence, on the three sides away from the casino. */
export const DOWNS_TREES: Array<{ x: number; z: number }> = (() => {
  const { minX, maxX, minZ, maxZ } = CHIP_DOWNS;
  const trees: Array<{ x: number; z: number }> = [];
  const wobble = (k: number, by: number) => Math.sin(k * 12.9898) * by;
  for (let i = 0; i < 13; i++)
    trees.push({ x: minX + ((maxX - minX) * (i + 0.5)) / 13, z: minZ - 6.5 + wobble(i + 1, 1.8) });
  for (let i = 0; i < 5; i++)
    trees.push({ x: maxX + 6 + wobble(i + 20, 1.2), z: minZ + 4 + i * 7.5 });
  for (const z of [minZ + 3, minZ + 9, maxZ - 15, maxZ - 9])
    trees.push({ x: minX - 6 + wobble(z, 1.2), z });
  return trees;
})();
/** How close to a rail a critter can stand: a body's width, and the rail's. */
const RAIL_CLEARANCE = 0.45;

/**
 * Whether a point is up against one of the rails (and so can't be walked to): the rails
 * are solid, so you watch from outside them and get onto the track only where they open.
 */
export function onDownsRail(x: number, z: number): boolean {
  // How far out from the oval's center line: the distance to the straight joining the
  // turns' centers, less the turns' radius.
  const along = Math.max(T.x - T.halfStraight, Math.min(T.x + T.halfStraight, x));
  const out = Math.hypot(x - along, z - T.z) - T.radius;
  const R = DOWNS_RAILS;
  if (Math.abs(out - R.inner) < RAIL_CLEARANCE) {
    const atGate = z > T.z && Math.abs(x - T.finishX) < R.gateGap;
    return !atGate;
  }
  if (Math.abs(out - R.outer) < RAIL_CLEARANCE) {
    // The gap is measured along the center line; out at the rail the turn is wider.
    const atBarn =
      x < T.x - T.halfStraight && Math.abs(z - T.z) < (R.barnGap * (T.radius + R.outer)) / T.radius;
    return !atBarn;
  }
  return false;
}

/** How far round the west turn's middle is: where the barn's path joins the track. */
export const BARN_JOIN = LEGS[0]! + TURN / 2;
/** A horse's walk, in meters per second. */
export const HORSE_WALK = 1.7;
/** Each field leaves the barn this far into its race's slot, a horse at a time. */
const LEAVE_BARN_MS = 12_000;
const LEAVE_GAP_MS = 700;
/** After the line, they ease from a gallop to a walk over this long. */
const PULL_UP_MS = 4_000;

/** Each runner's lane: the favourite's draw doesn't matter, so it's just the runner's number. */
export const laneOffset = (runner: number) => -2.6 + runner * 1.05;

export interface HorsePose extends TrackPoint {
  /** Meters per second: 0 standing, a walk, or a gallop. */
  speed: number;
}

/** Where the barn's path leaves the track, in a runner's lane, and the door. */
function barnPath(runner: number): { door: { x: number; z: number }; join: TrackPoint } {
  return {
    door: { x: DOWNS_BARN.maxX - 0.5, z: DOWNS_BARN.doorZ },
    join: downsPoint(BARN_JOIN, laneOffset(runner)),
  };
}

const facing = (dx: number, dz: number) => Math.atan2(dx, dz);

/**
 * Where runner `runner` of race `race` is at `now`, or null while it's in the barn.
 * `run` is the race once its seed is out (null till the gates open: the field
 * waits in the gate till it is).
 */
export function horsePose(
  race: number,
  runner: number,
  run: RaceRun | null,
  now: number,
): HorsePose | null {
  const t = now - race * RACE_CYCLE_MS;
  const lane = laneOffset(runner);
  const { door, join } = barnPath(runner);
  const toJoin = Math.hypot(join.x - door.x, join.z - door.z);
  const ms = t - BETTING_MS;
  if (ms < 0 || !run) {
    // Out of the barn, onto the track, and back along it to the line.
    const walked = ((t - LEAVE_BARN_MS - runner * LEAVE_GAP_MS) / 1000) * HORSE_WALK;
    if (walked < 0) return null;
    if (walked < toJoin) {
      const f = walked / toJoin;
      return {
        x: door.x + (join.x - door.x) * f,
        z: door.z + (join.z - door.z) * f,
        rotY: facing(join.x - door.x, join.z - door.z),
        speed: HORSE_WALK,
      };
    }
    const back = walked - toJoin;
    // In the gate, facing the way they'll run.
    if (back >= BARN_JOIN) return { ...downsPoint(0, lane), speed: 0 };
    const p = downsPoint(BARN_JOIN - back, lane);
    return { ...p, rotY: p.rotY + Math.PI, speed: HORSE_WALK };
  }
  const finish = run.times[runner]!;
  if (ms < finish)
    return {
      ...downsPoint(progress(run, runner, ms) * DOWNS_LAP, lane),
      speed: gallop(run, runner),
    };
  // Past the line: pulling up, then walking on round to the barn and in.
  const after = Math.max(0, ms - finish) / 1000;
  const v = gallop(run, runner);
  const pull = PULL_UP_MS / 1000;
  const eased = ((v + HORSE_WALK) / 2) * pull;
  const s =
    after < pull
      ? v * after - ((v - HORSE_WALK) * after * after) / (2 * pull)
      : eased + (after - pull) * HORSE_WALK;
  const speed = after < pull ? v - ((v - HORSE_WALK) * after) / pull : HORSE_WALK;
  if (s < BARN_JOIN) return { ...downsPoint(DOWNS_LAP + s, lane), speed };
  const off = s - BARN_JOIN;
  if (off >= toJoin) return null;
  const f = off / toJoin;
  return {
    x: join.x + (door.x - join.x) * f,
    z: join.z + (door.z - join.z) * f,
    rotY: facing(door.x - join.x, door.z - join.z),
    speed: HORSE_WALK,
  };
}

/** A runner's average speed round the lap, in meters per second. */
const gallop = (run: RaceRun, runner: number) => DOWNS_LAP / (run.times[runner]! / 1000);

/**
 * How far the starting gate has been rolled into the infield, 0 to 1: out of the way
 * a moment after the gates open, back across the track once the field is home and gone.
 */
export function gateAway(race: number, now: number): number {
  const ms = now - race * RACE_CYCLE_MS - BETTING_MS;
  const roll = 4_000;
  if (ms < 1_000) return 0;
  if (ms < 1_000 + roll) return (ms - 1_000) / roll;
  // The race before's horses are well past the line by the time it rolls back.
  const back = RACE_CYCLE_MS - BETTING_MS - roll;
  if (ms < back) return 1;
  return Math.max(0, 1 - (ms - back) / roll);
}

/** The starting gate's doors: shut once the last horse is in, till they spring open for the off. */
export function gateShut(race: number, now: number): boolean {
  const ms = now - race * RACE_CYCLE_MS - BETTING_MS;
  return ms > -2_200 && ms < 0;
}

/** Whether race `race` is being run at `now` (from the gates opening till the last is home). */
export function downsRacing(race: number, now: number): boolean {
  const ms = now - race * RACE_CYCLE_MS - BETTING_MS;
  return ms >= 0 && ms < RACE_OVER_MS;
}
