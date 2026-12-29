/**
 * The sea off Chip Beach: how the sand slopes away under it, where it's deep enough to swim,
 * and the ladders between it and the pier.
 *
 * It's all on the ground floor, like the grass: nobody's ever over or under anyone else, as
 * the pier's too low over the water to swim beneath. You go round it, or up a ladder.
 */
import { BEACH, PIER, PIER_HEAD, SHORE_X, type Rect } from './layout';

/** The water's surface, below the sand and the pier (m). */
export const SEA_Y = -0.75;
/** The sand slopes down from `top` to `foot` (x), by `drop` in all. */
export const SHELF = { top: SHORE_X + 7, foot: SHORE_X - 9, drop: 1.5 };
/** As far as you can swim: a line of buoys marks its edges. */
export const SEA: Rect = { minX: -448, maxX: BEACH.minX + 0.5, minZ: BEACH.minZ, maxZ: BEACH.maxZ };
/** Swimmers are kept this far off the pier, more than the slack a step is allowed. */
const PIER_GAP = 0.8;
/** Out past here you're out of your depth, and swimming. */
export const SWIM_X = -351;
/** Your feet hang this far below the surface, and it takes this far to float up level (m). */
export const FLOAT = 1.5;
const FLOATS_IN = 4;

/** In the water, metres a second: at your own pace, flat out, and worn out. */
export const SWIM_SPEED = 3.4;
export const SWIM_FAST = 5.2;
export const SWIM_TIRED = 2;
/** Wading: this share of your pace on land. */
export const WADE = 0.7;

const within = (r: Rect, x: number, z: number, by = 0) =>
  x >= r.minX - by && x <= r.maxX + by && z >= r.minZ - by && z <= r.maxZ + by;
const byPier = (x: number, z: number, gap = 0) =>
  within(PIER, x, z, gap) || within(PIER_HEAD, x, z, gap);

/** Out in the sea, clear of the pier. */
export const inSea = (x: number, z: number): boolean =>
  within(SEA, x, z) && !byPier(x, z, PIER_GAP);
/** Anywhere out over the water, in or past the swimmers' part of it. */
export const offshore = (x: number, z: number): boolean => x < SEA.maxX && !byPier(x, z);
/** In the water right by the pier, too far off its edge to be somebody on it. */
export const besidePier = (x: number, z: number): boolean =>
  within(SEA, x, z) && byPier(x, z, PIER_GAP) && !byPier(x, z, PIER_GAP / 2);
/** Up on the pier. */
export const onPier = (x: number, z: number): boolean => byPier(x, z);

/** The sand under you at the water's edge (0 up the beach). */
export function seabed(x: number, z: number): number {
  if (x >= SHELF.top || z < SEA.minZ || z > SEA.maxZ || byPier(x, z)) return 0;
  return -SHELF.drop * Math.min(1, (SHELF.top - x) / (SHELF.top - SHELF.foot));
}

/** Out of your depth. */
export const swimming = (x: number, z: number): boolean => x < SWIM_X && inSea(x, z);
/** In the water at all. */
export const wading = (x: number, z: number): boolean => inSea(x, z) && seabed(x, z) < SEA_Y;

/** How high someone's feet are at the water's edge or in it: on the sand, or hanging. */
export function feetInSea(x: number, z: number): number {
  const sand = seabed(x, z);
  if (!swimming(x, z)) return sand;
  const deep = Math.min(1, (SWIM_X - x) / FLOATS_IN);
  const from = seabed(SWIM_X, z);
  return from + (SEA_Y - FLOAT - from) * deep;
}

/** Walking pace, changed by the water you're in: `fast` flat out, `tired` with no breath left. */
export function paceInSea(x: number, z: number, pace: number, fast: boolean, tired: boolean) {
  if (swimming(x, z)) return tired ? SWIM_TIRED : fast ? SWIM_FAST : SWIM_SPEED;
  return wading(x, z) ? pace * WADE : pace;
}

/** Ladders up the side of the pier: where you stand at the top, and float at the bottom. */
export const PIER_LADDERS = [
  { x: PIER_HEAD.minX + 6, z: PIER_HEAD.minZ, out: -1 },
  { x: PIER_HEAD.minX + 6, z: PIER_HEAD.maxZ, out: 1 },
  { x: -370, z: PIER.minZ, out: -1 },
  { x: -370, z: PIER.maxZ, out: 1 },
].map(({ x, z, out }) => ({
  x,
  z,
  /** Which way the water is (along z). */
  out,
  top: { x, z: z - out * 0.9 },
  foot: { x, z: z + out * 1.4 },
}));
export const LADDER_REACH = 1.7;

/** The ladder in reach, and where taking it puts you: into the water, or up on the pier. */
export function ladderFrom(x: number, z: number, slack = 0) {
  const wet = inSea(x, z);
  for (const l of PIER_LADDERS) {
    const [from, to] = wet ? [l.foot, l.top] : [l.top, l.foot];
    if (Math.hypot(x - from.x, z - from.z) <= LADDER_REACH + slack && (wet || onPier(x, z)))
      return { to, dive: !wet, rotY: l.out > 0 === !wet ? 0 : Math.PI };
  }
  return null;
}
