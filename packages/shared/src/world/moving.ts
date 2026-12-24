/**
 * The moving job (Paws Movers): sign on at the post office's board and a box truck waits at
 * the curb out front. Each move is a family's things, from one house to another:
 *
 * 1. Drive to the house they're leaving. Their boxes and furniture are piled by the front
 *    door.
 * 2. Carry them to the truck one at a time (E at the pile to pick one up, E at the truck's
 *    back doors to load it). Your arms are full, so no running.
 * 3. Drive to their new house, and carry everything from the truck to its front door.
 *
 * A move pays for every piece, plus a bonus for getting it done within par. Every crash
 * with things in the back breaks something and takes some off the bonus. Three moves make
 * a shift; then the truck goes back to the post office.
 */
import { HOUSES, OAK_STREET, LANE_ROAD, forSale, type House } from './layout';
import { CAR_HALF_WIDTH, CAR_MODELS } from './cars';

interface Point {
  x: number;
  z: number;
}

/** Where the moving truck waits: at the curb in front of the post office, facing east. */
export const MOVING_TRUCK_SPOT = {
  x: 4,
  z: OAK_STREET.at - LANE_ROAD / 2 + CAR_HALF_WIDTH + 0.35,
  rotY: Math.PI / 2,
};

export const MOVE_ITEMS = ['box', 'box', 'lamp', 'chair', 'tv', 'plant', 'box', 'boxes'] as const;
export type MoveItem = (typeof MOVE_ITEMS)[number];

export const MOVE_ITEM_INFO: Record<MoveItem, { name: string; emoji: string }> = {
  box: { name: 'a box', emoji: '📦' },
  boxes: { name: 'a stack of boxes', emoji: '📦' },
  lamp: { name: 'a lamp', emoji: '🪔' },
  chair: { name: 'a chair', emoji: '🪑' },
  tv: { name: 'the TV', emoji: '📺' },
  plant: { name: 'a pot plant', emoji: '🪴' },
};

/** Things in a move: at least this many, at most that. */
export const MOVE_MIN_ITEMS = 5;
export const MOVE_MAX_ITEMS = 7;
/** What each piece pays, delivered. */
export const MOVE_ITEM_FEE = 6;
/** The most a move's bonus can be, and what each breakage takes off it. */
export const MOVE_MAX_BONUS = 40;
export const MOVE_BREAK_COST = 6;
/** How close to the pile, the truck's back doors, or the new front door you must be (m). */
export const MOVE_REACH = 2.4;
/** The truck must be parked this close to a house to load at it or unload into it (m). */
export const MOVE_TRUCK_NEAR = 18;

/** Par's pace along the streets, each piece's carry, and the slack (ms). */
const PAR_SPEED = 7;
const PAR_PER_ITEM_MS = 9000;
const PAR_SLACK_MS = 40_000;
/** Each this long over par knocks a coin off the bonus (ms). */
const BONUS_STEP_MS = 2000;

const blocks = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

/** Where a house's things are piled (and the new family's go): on the path by the door. */
export function moveSpot(house: House): Point {
  // A step out from the door toward the street.
  const out = { x: house.gate.x - house.door.x, z: house.gate.z - house.door.z };
  const d = Math.hypot(out.x, out.z) || 1;
  return { x: house.door.x + (out.x / d) * 1.6, z: house.door.z + (out.z / d) * 1.6 };
}

/** The truck's back doors (where you load and unload), from where it's parked. */
export function truckDoors(truck: { x: number; z: number; rotY: number }): Point {
  const back = CAR_MODELS.movingtruck.length / 2 + 0.7;
  return { x: truck.x - Math.sin(truck.rotY) * back, z: truck.z - Math.cos(truck.rotY) * back };
}

/** How long a move should take from where the truck is (ms). */
export function movePar(from: Point, a: House, b: House, items: number): number {
  const drive = blocks(from, a) + blocks(a, b);
  return Math.round((drive / PAR_SPEED) * 1000 + items * 2 * PAR_PER_ITEM_MS + PAR_SLACK_MS);
}

/** The bonus for a move done in `tookMs` with `breaks` things broken. */
export function moveBonus(tookMs: number, parMs: number, breaks: number): number {
  const late = Math.max(0, Math.ceil((tookMs - parMs) / BONUS_STEP_MS));
  return Math.max(0, MOVE_MAX_BONUS - late - breaks * MOVE_BREAK_COST);
}

/** The families who move (the name on the job card). */
export const MOVE_FAMILIES = [
  'Whiskers',
  'Bramble',
  'Puddleby',
  'Nutley',
  'Fluffington',
  'Hopkins',
  'Burrows',
  'Tumbleweed',
  'Pawsworth',
  'Mossbottom',
  'Featherby',
  'Quill',
];

/**
 * A new move: two different houses (not the one you're at), and the family's things, picked
 * with `pick(n)` (a random 0…n−1).
 */
export function pickMove(
  pick: (n: number) => number,
  not?: string,
): { family: string; from: string; to: string; items: MoveItem[] } {
  const pool = HOUSES.filter((h) => forSale(h) && h.id !== not);
  const from = pool[pick(pool.length)]!;
  const others = pool.filter((h) => h !== from);
  const to = others[pick(others.length)]!;
  const count = MOVE_MIN_ITEMS + pick(MOVE_MAX_ITEMS - MOVE_MIN_ITEMS + 1);
  const items = Array.from({ length: count }, () => MOVE_ITEMS[pick(MOVE_ITEMS.length)]!);
  const family = MOVE_FAMILIES[pick(MOVE_FAMILIES.length)]!;
  return { family, from: from.id, to: to.id, items };
}

/** A move, as the server tells the mover. */
export interface MoveView {
  /** The family, and the houses they're moving from and to. */
  family: string;
  from: string;
  to: string;
  /** Still by the old front door; in the truck; at the new front door. */
  pile: MoveItem[];
  truck: MoveItem[];
  delivered: MoveItem[];
  /** What you're carrying, if anything, and where it came from (the pile, or the truck). */
  carrying: MoveItem | null;
  carriedFrom: 'pile' | 'truck' | null;
  breaks: number;
  parMs: number;
  elapsedMs: number;
}
