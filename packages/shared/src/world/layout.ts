/**
 * Areas are described as DATA, not code.
 *
 * The server uses a layout for spawn points, movement bounds and which game
 * tables exist; the client uses the same layout to place 3D models. Growing or
 * rearranging the casino (or adding a town later) means editing or adding a
 * layout, not rewriting either side.
 */
import type { GameKind, TableStakes } from '../protocol/messages';
import {
  CHIP_DOWNS,
  DOWNS_FINISH,
  DOWNS_OBSTACLES,
  DOWNS_POLES,
  DOWNS_POND,
  DOWNS_PATH,
  DOWNS_WINDOW,
  DOWNS_WINDOW_OBSTACLES,
} from './downs';
import {
  BANK_BOULDERS,
  BOARD_POSTS,
  SPEEDWAY,
  SPEEDWAY_GATE,
  SPEEDWAY_NORTH_GATE,
  STAND_SEATS,
  STAND_WALKS,
  TRACKS,
} from './speedway';
import { seatSpots } from './seats';
import { FOOD_STALLS, PIER_STALL } from '../core/food';

/** Which floor something is on: 0 is the ground floor. Leaving it out means 0. */
export interface OnLevel {
  level?: number;
}

export interface Circle extends OnLevel {
  x: number;
  z: number;
  r: number;
}

/** An axis-aligned rectangle on the floor plan. */
export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** A solid box on the floor plan: a counter, a shelf, a hedge, a wall. */
export interface Solid extends Rect, OnLevel {}

/** One floor of a building. Upper floors sit on top of the ones below. */
export interface FloorLayout {
  level: number;
  name: string;
  /** Height of this floor's surface. */
  y: number;
  /** Openings you can't stand on, like the stairwell. */
  holes: Rect[];
  /**
   * Walkable ground on this floor beyond the area's bounds: a doorway, the
   * street outside. They overlap where you can walk from one to the next, and
   * the gaps between them are walls.
   */
  regions?: Rect[];
  /**
   * More walkable ground out in town. It's walked like the regions, but NPC
   * patrons keep to the casino and its street, so their path-finding grid
   * (and the sun's shadows) can stay small.
   */
  town?: Rect[];
  /** A balcony out over the street, through doorways in the front wall. */
  balcony?: Balcony;
}

/** A balcony on an upper floor, outside the building's front (maxZ) wall. */
export interface Balcony extends Rect {
  /** Doorways through the front wall to the balcony: center along x, and width. */
  doors: Doorway[];
}

/**
 * A room off the main room on the ground floor, through a doorway in the main
 * room's maxX wall (the right-hand wall, seen from the front doors).
 */
export interface Wing {
  id: string;
  name: string;
  /** The room's walkable floor. Its walls stand WALL_GAP outside it, like the main room's. */
  bounds: Rect;
  /** The opening in the wall it shares with the main room: center along z, and width. */
  door: { z: number; width: number };
  /** Which side of the main room it's on: +1 the right (+x, the default), -1 the left. */
  side?: 1 | -1;
  /** How it's decorated. */
  theme?: 'highRoller' | 'foodCourt';
}

/** A doorway in the building's front wall (the bounds' maxZ side). */
export interface Doorway {
  /** Center of the opening, along the wall. */
  x: number;
  /** Width of the opening in the wall. */
  width: number;
}

/**
 * A straight flight of stairs between two floors. You step on at the bottom end
 * (on `from`) or the top end (on `to`); the sides have railings.
 */
export interface Stairs extends Rect {
  id: string;
  /** The axis the stairs run along, and which way is up (+1: toward max). */
  axis: 'x' | 'z';
  ascends: 1 | -1;
  from: number;
  to: number;
}

/** The floor something is on (0 if the layout leaves it out). */
export const levelOf = (thing: OnLevel): number => thing.level ?? 0;

export interface TableLayout extends OnLevel {
  id: string;
  game: GameKind;
  /** Display name shown above the table. */
  name: string;
  stakes: TableStakes;
  x: number;
  z: number;
  /** Facing angle in radians (players sit on the +z side when rotY = 0). */
  rotY: number;
  seats: number;
  /** How close a player must be to sit down. */
  interactRadius: number;
}

/** Something to walk up to that isn't a game table: the cashier now, job stations and shops later. */
export interface StationLayout extends OnLevel {
  id: string;
  kind:
    | 'cashier'
    | 'bar'
    | 'salon'
    | 'tailor'
    | 'mart'
    | 'gym'
    | 'bank'
    | 'dealership'
    | 'food'
    | 'jobs'
    | 'sportsbook';
  name: string;
  x: number;
  z: number;
  /** Facing angle in radians (the counter's front faces +z when rotY = 0). */
  rotY: number;
  /** How close a player must be to use it. */
  interactRadius: number;
}

/** A seat that isn't at a game table: a bar stool or a lounge couch. Anyone can sit. */
export interface LoungeSeat extends OnLevel {
  id: string;
  kind: 'stool' | 'couch' | 'bench' | 'chair' | 'bleacher' | 'log';
  /** Where a seated critter sits, and which way it faces. */
  x: number;
  z: number;
  rotY: number;
  /** Height of the seat cushion. */
  height: number;
}

/** A wall-mounted TV. The screen faces (sin rotY, cos rotY). */
export interface TvLayout extends OnLevel {
  id: string;
  x: number;
  /** Height of the screen's center above its floor. */
  y: number;
  z: number;
  rotY: number;
  /** Screen width (16:9). */
  width: number;
}

/** A standing spot for watching a TV (NPCs gather here). */
export interface WatchSpot extends OnLevel {
  tvId: string;
  x: number;
  z: number;
  rotY: number;
}

/** How close you must be to a lounge seat to sit on it. */
export const SEAT_REACH = 1.8;

/** A point in a station's (or table's) own space, in area coordinates. */
export function localPoint(
  origin: { x: number; z: number; rotY: number },
  lx: number,
  lz: number,
): { x: number; z: number } {
  const c = Math.cos(origin.rotY);
  const s = Math.sin(origin.rotY);
  return { x: origin.x + lx * c + lz * s, z: origin.z - lx * s + lz * c };
}

/** A solid box in something's own space (turned by quarter turns only), out in the world. */
function boxAt(
  origin: { x: number; z: number; rotY: number },
  [x0, x1]: readonly [number, number],
  [z0, z1]: readonly [number, number],
  level = 0,
): Solid {
  const a = localPoint(origin, x0, z0);
  const b = localPoint(origin, x1, z1);
  return {
    minX: Math.min(a.x, b.x),
    maxX: Math.max(a.x, b.x),
    minZ: Math.min(a.z, b.z),
    maxZ: Math.max(a.z, b.z),
    ...(level ? { level } : {}),
  };
}

/** Bar stools sit along the counter, in the bar's own space. */
export const BAR_STOOL_X = [-2.7, -1.35, 1.35, 2.7];
export const BAR_STOOL_Z = 1.25;

/** The stools in front of a bar station, facing the counter. */
export function barStools(bar: StationLayout): LoungeSeat[] {
  return BAR_STOOL_X.map((lx, i) => ({
    id: `stool-${i + 1}`,
    kind: 'stool',
    ...localPoint(bar, lx, BAR_STOOL_Z),
    rotY: bar.rotY + Math.PI,
    height: 0.92,
  }));
}

export interface AreaLayout {
  id: string;
  name: string;
  /** Takes in the town outside (and so the speedway's hills). */
  outdoors?: true;
  /** The building's walkable floor; its walls stand just outside. Floors can add regions beyond it. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawn: { x: number; z: number; rotY: number };
  tables: TableLayout[];
  stations: StationLayout[];
  /** Solid objects players can't walk through (approximated as circles). */
  obstacles: Circle[];
  /** Solid boxes, at the size you see: the movement rules keep a body's width from them. */
  solids?: Solid[];
  /** Bar stools and couches. */
  seats: LoungeSeat[];
  tvs: TvLayout[];
  watchSpots: WatchSpot[];
  /** Every floor, ground floor first. The bounds apply to all of them; a floor's regions add more ground. */
  floors: FloorLayout[];
  stairs: Stairs[];
  /** The way out to the street, if the building has one. */
  frontDoor?: Doorway;
  /** Rooms off the main room. Their floors and doorways are also listed in the ground floor's regions. */
  wings?: Wing[];
}

/** Height of one storey: the ground floor's walls, and where the floor above sits. */
export const STOREY_HEIGHT = 9.5;

/** The walls stand this far outside the walkable bounds (a critter's shoulder room). */
export const WALL_GAP = 1;

const BAR: StationLayout = {
  id: 'bar',
  kind: 'bar',
  name: 'Bar',
  x: -17.4,
  z: -8,
  rotY: Math.PI / 2,
  interactRadius: 3.4,
};

/** A two-seat couch: the seats, and the obstacles its body puts in the way. */
function couch(
  n: number,
  origin: { x: number; z: number; rotY: number },
  level = 0,
): { origin: typeof origin; seats: LoungeSeat[]; obstacles: Circle[] } {
  return {
    origin,
    seats: [-0.6, 0.6].map((lx, j) => ({
      id: `couch-${n}-${j + 1}`,
      kind: 'couch',
      ...localPoint(origin, lx, 0),
      rotY: origin.rotY,
      height: 0.5,
      ...(level ? { level } : {}),
    })),
    obstacles: [-0.55, 0.55].map((lx) => ({
      ...localPoint(origin, lx, -0.2),
      r: 0.75,
      ...(level ? { level } : {}),
    })),
  };
}

/**
 * The lounge: two couches facing the TV on the back wall, along from the stairs' foot
 * (x −4) so there's room to walk round them onto the stairs.
 */
export const LOUNGE_X = -10.1;
const COUCHES = [LOUNGE_X - 1.7, LOUNGE_X + 1.7].map((x, i) =>
  couch(i + 1, { x, z: -10.8, rotY: Math.PI }),
);

/** Upstairs: two couches facing a TV on the left wall. */
const VIP_COUCHES = [4.6, 7.6].map((z, i) => couch(i + 3, { x: -14, z, rotY: -Math.PI / 2 }, 1));

/** The stairs run up along the back wall, from beside the lounge to beside the cashier. */
const STAIRS: Stairs = {
  id: 'stairs-1',
  minX: -4,
  maxX: 7,
  minZ: -14,
  maxZ: -11.4,
  axis: 'x',
  ascends: 1,
  from: 0,
  to: 1,
};

const UP = { level: 1 } as const;

/** The sportsbook counter, against the Games Floor's back wall, right of the stairwell. */
export const SPORTSBOOK = { x: 12.5, z: -13.1 } as const;

/** The casino's walkable floor; the front doors open onto the street on its maxZ side. */
const BUILDING = { minX: -18, maxX: 18, minZ: -14, maxZ: 14 };
const FRONT_DOOR: Doorway = { x: 0, width: 5 };

/**
 * Outside: a short walk through the doors, then the street (sidewalk, road and
 * the far sidewalk). The street is one wide region so later areas, like a
 * town, can join it at either end.
 */
export const STREET: Rect = { minX: -34, maxX: 34, minZ: BUILDING.maxZ + 2, maxZ: 41.7 };
const DOORWAY: Rect = {
  minX: FRONT_DOOR.x - FRONT_DOOR.width / 2 + 0.6,
  maxX: FRONT_DOOR.x + FRONT_DOOR.width / 2 - 0.6,
  minZ: BUILDING.maxZ - 1,
  maxZ: STREET.minZ + 0.5,
};

/**
 * The Games Floor's balcony: the length of the front wall, out over the
 * sidewalk, with a door either side of the big CHIP CHUMS sign.
 */
export const BALCONY: Balcony = {
  minX: BUILDING.minX + 0.6,
  maxX: BUILDING.maxX - 0.6,
  minZ: BUILDING.maxZ + WALL_GAP + 0.75,
  maxZ: BUILDING.maxZ + 4.6,
  doors: [-14.5, 14.5].map((x) => ({ x, width: 3 })),
};

/**
 * An opening in the Games Floor over the main floor, railed all round: from
 * upstairs you look down on the Friendly Hold'em and blackjack tables, and
 * from downstairs up at the Games Floor.
 */
export const ATRIUM: Rect = { minX: -10, maxX: -1, minZ: 1, maxZ: 11 };

/** The openings in a floor you can look down through (not stairwells). */
export function openingsIn(area: AreaLayout, level: number): Rect[] {
  const floor = area.floors.find((f) => f.level === level);
  const stairwell = (h: Rect) =>
    area.stairs.some(
      (st) => st.minX === h.minX && st.maxX === h.maxX && st.minZ === h.minZ && st.maxZ === h.maxZ,
    );
  return (floor?.holes ?? []).filter((h) => !stairwell(h));
}

/** The walk through the balcony doors, from inside onto the balcony. */
export function balconyDoorways(area: { maxZ: number }, balcony: Balcony): Rect[] {
  return balcony.doors.map((d) => ({
    minX: d.x - d.width / 2 + 0.6,
    maxX: d.x + d.width / 2 - 0.6,
    minZ: area.maxZ - 1,
    maxZ: balcony.minZ + 0.5,
  }));
}

/** Two couches on the balcony, looking out over the street. */
const BALCONY_COUCHES = [-6, 6].map((x, i) => couch(i + 5, { x, z: BALCONY.minZ + 1, rotY: 0 }, 1));

/** The walk through a wing's doorway, from the main room into the wing. */
export function wingDoorway(main: Rect, wing: Wing): Rect {
  const half = wing.door.width / 2 - 0.6;
  const [minX, maxX] =
    (wing.side ?? 1) === 1
      ? [main.maxX - 1, wing.bounds.minX + 1]
      : [wing.bounds.maxX - 1, main.minX + 1];
  return { minX, maxX, minZ: wing.door.z - half, maxZ: wing.door.z + half };
}

/**
 * The High Roller Room: a wing off the right-hand wall of the main floor,
 * behind velvet ropes, with the high-stakes tables and the jackpot slots.
 */
export const HIGH_ROLLER: Wing = {
  id: 'high-roller',
  name: 'High Roller Room',
  bounds: { minX: BUILDING.maxX + 2, maxX: 40, minZ: BUILDING.minZ, maxZ: 6 },
  door: { z: -1, width: 4 },
};

/** Velvet rope posts either side of the High Roller Room's doorway, on the main floor side. */
export const VELVET_ROPE_POSTS: Circle[] = [-1, 1].map((side) => ({
  x: BUILDING.maxX - 0.7,
  z: HIGH_ROLLER.door.z + side * (HIGH_ROLLER.door.width / 2 + 0.6),
  r: 0.3,
}));

/**
 * The Food Court: a wing off the left-hand wall of the main floor, with food
 * stalls along its walls and café tables in the middle.
 */
export const FOOD_COURT: Wing = {
  id: 'food-court',
  name: 'Food Court',
  bounds: { minX: -46, maxX: BUILDING.minX - 2, minZ: BUILDING.minZ, maxZ: 8 },
  door: { z: 2, width: 5 },
  side: -1,
  theme: 'foodCourt',
};

/** A food stall: its counter (the front faces the room), and the cook's spot behind it. */
export interface StallLayout {
  stall: string;
  x: number;
  z: number;
  rotY: number;
}

/** Three stalls along the far wall, three along the back. */
export const FOOD_STALL_SPOTS: StallLayout[] = FOOD_STALLS.map((stall, i) =>
  i < 3
    ? {
        stall: stall.id,
        x: FOOD_COURT.bounds.minX + 1.4,
        z: [-7.5, -1, 5.5][i]!,
        rotY: Math.PI / 2,
      }
    : { stall: stall.id, x: [-38.5, -32, -25.5][i - 3]!, z: FOOD_COURT.bounds.minZ + 1.4, rotY: 0 },
);

/** The café tables, and the chairs around each. */
export const CAFE_TABLES = [-38, -32.5, -27].flatMap((x) => [-4.5, 2.5].map((z) => ({ x, z })));
const CAFE_SEATS: LoungeSeat[] = CAFE_TABLES.flatMap((t, i) =>
  [0, 1, 2, 3].map((k) => {
    const a = (k * Math.PI) / 2;
    return {
      id: `cafe-${i + 1}-${k + 1}`,
      kind: 'chair' as const,
      x: t.x + Math.sin(a) * 1.15,
      z: t.z + Math.cos(a) * 1.15,
      // Facing the table.
      rotY: a + Math.PI,
      height: 0.55,
    };
  }),
);

/** Where the road runs (between the curbs), and the sidewalks either side of it. */
export const ROAD = { minZ: 23, maxZ: 36 };

// ------------------------------------------------------------------ the town

/** The middle of town, with the casino and the shops, is this far along Main Street each way. */
export const TOWN_EDGE = 100;

/** The shops facing the casino across Main Street, left to right (seen from the casino). */
export const STOREFRONTS = [
  { name: 'DONUT DEN', color: '#ff9fc6', awning: '#ff5fb0' },
  { name: 'PIXEL ARCADE', color: '#7b4bd1', awning: '#3cc6c0' },
  { name: 'CRITTER CUTS', color: '#3cc6c0', awning: '#ffffff', station: 'salon' },
  { name: 'MOON DINER', color: '#4b8bff', awning: '#ffd84d' },
  { name: 'ACORN BANK', color: '#d9a33a', awning: '#2fae64', station: 'bank' },
  { name: 'PAW POWER GYM', color: '#e8414b', awning: '#2a1f3d', station: 'gym' },
  { name: 'CORNER MART', color: '#2fae64', awning: '#ffd84d', station: 'mart' },
  { name: 'THREADS', color: '#ffc83d', awning: '#4b8bff', station: 'tailor' },
  { name: 'NOODLE HUT', color: '#9a5530', awning: '#ffd84d' },
] as const;
export const STOREFRONT_WIDTH = 11;
/** Where the shop fronts stand (the far sidewalk's back edge). */
export const STOREFRONT_Z = ROAD.maxZ + 6;
/** A storefront's center along the street, and its door. */
export function storefrontAt(i: number): { x: number; doorX: number } {
  const x = (i - (STOREFRONTS.length - 1) / 2) * STOREFRONT_WIDTH;
  return { x, doorX: x + 3.2 };
}

/** How deep a shop is, front to back. */
export const SHOP_DEPTH = 13;

/**
 * An open shop you can walk into: the room, the doorway from the sidewalk,
 * the counter (with a worker behind it), and the furniture in the way.
 */
export interface ShopInterior {
  kind: 'salon' | 'tailor' | 'mart' | 'gym' | 'bank';
  /** The storefront's center along the street, and its door. */
  x: number;
  doorX: number;
  room: Rect;
  door: Rect;
  /** The middle of the counter; the worker stands behind it (+z), customers in front. */
  counter: { x: number; z: number };
  obstacles: Circle[];
}

function shopInterior(kind: ShopInterior['kind'], i: number): ShopInterior {
  const { x, doorX } = storefrontAt(i);
  const front = STOREFRONT_Z;
  const back = STOREFRONT_Z + SHOP_DEPTH;
  const counter = { x: x - 1.5, z: back - 2.6 };
  const furniture =
    kind === 'gym'
      ? // The bench press and the punching bag (you step onto the treadmills).
        gymEquipment(x, front).flatMap((e) => (e.block ? [{ x: e.x, z: e.z, r: e.block }] : []))
      : kind === 'salon'
        ? // Two barber chairs facing mirrors on the left wall, and the waiting bench.
          [
            { x: x - 4, z: front + 2.6, r: 0.7 },
            { x: x - 4, z: front + 4.9, r: 0.7 },
            { x: x + 4.2, z: back - 2.2, r: 0.6 },
            { x: x + 4.2, z: back - 3.4, r: 0.6 },
          ]
        : kind === 'mart'
          ? // Two aisles of shelves down the middle, and the drinks fridge on the left wall.
            [
              ...[-2.6, -0.2].flatMap((dx) =>
                [front + 1.8, front + 3].map((z) => ({ x: x + dx, z, r: 0.6 })),
              ),
              ...[front + 1.6, front + 3.2, front + 4.8].map((z) => ({ x: x - 4.8, z, r: 0.55 })),
            ]
          : kind === 'bank'
            ? // The vault at the back, the gate between it and the counter, two desks and a plant.
              [
                ...[-0.85, 0, 0.85].map((dx) => ({ x: x + 2.7 + dx, z: back - 1.2, r: 0.9 })),
                { x: x + 0.75, z: back - 1.4, r: 0.6 },
                { x: x + 0.8, z: back - 0.6, r: 0.6 },
                { x: x + 4.45, z: back - 0.7, r: 0.6 },
                { x: x - 4.2, z: front + 2.6, r: 0.75 },
                { x: x - 4.2, z: front + 5.4, r: 0.75 },
                { x: x - 4.3, z: back - 4.6, r: 0.5 },
              ]
            : // Two round clothes racks, a mannequin, and the hat stand.
              [
                { x: x - 3.4, z: front + 2.8, r: 0.95 },
                { x: x - 0.6, z: front + 2.8, r: 0.95 },
                { x: x + 4.1, z: back - 1.4, r: 0.5 },
                { x: x + 4.1, z: back - 3.2, r: 0.5 },
              ];
  return {
    kind,
    x,
    doorX,
    room: {
      minX: x - STOREFRONT_WIDTH / 2 + 0.75,
      maxX: x + STOREFRONT_WIDTH / 2 - 0.75,
      minZ: front + 0.35,
      maxZ: back - 0.5,
    },
    door: { minX: doorX - 0.75, maxX: doorX + 0.75, minZ: STREET.maxZ - 0.5, maxZ: front + 1 },
    counter,
    obstacles: [
      // The counter, and the space behind it where the worker stands.
      ...[-1.1, 0, 1.1].map((dx) => ({ x: counter.x + dx, z: counter.z, r: 0.6 })),
      ...[-1.1, 0, 1.1].map((dx) => ({ x: counter.x + dx, z: counter.z + 1.2, r: 0.7 })),
      ...furniture,
    ],
  };
}

/**
 * The gym's machines (see body.ts): where each stands, which way you face on it, where you
 * stand to use it, and how much room it takes up (none for a treadmill: you're on it).
 */
function gymEquipment(x: number, front: number) {
  return [
    {
      id: 'treadmill-0',
      station: 'treadmill' as const,
      x: x - 3.6,
      z: front + 2.9,
      rotY: Math.PI,
      block: 0,
    },
    {
      id: 'treadmill-1',
      station: 'treadmill' as const,
      x: x - 3.6,
      z: front + 5.7,
      rotY: Math.PI,
      block: 0,
    },
    { id: 'bag', station: 'bag' as const, x: x + 0.3, z: front + 8.2, rotY: 0, block: 0.55 },
    { id: 'bench', station: 'bench' as const, x: x + 3.4, z: front + 8, rotY: 0, block: 0.7 },
  ].map((e) => ({
    ...e,
    // Where you stand: on the treadmill, or just in front of the bag or the bar.
    spot: e.block ? { x: e.x, z: e.z - 1.2 } : { x: e.x, z: e.z },
  }));
}

/** The shops you can go into (the others are still "coming soon"). */
export const SHOP_INTERIORS: ShopInterior[] = STOREFRONTS.flatMap((shop, i) =>
  'station' in shop ? [shopInterior(shop.station, i)] : [],
);
/**
 * The Acorn Bank, and its vault: a steel strongroom against the back wall, its front at
 * `front`, and where you stand to work on it.
 */
export const BANK = SHOP_INTERIORS.find((s) => s.kind === 'bank')!;
export const BANK_VAULT = {
  x: BANK.x + 2.7,
  front: STOREFRONT_Z + SHOP_DEPTH - 1.9,
  spot: { x: BANK.x + 2.7, z: STOREFRONT_Z + SHOP_DEPTH - 3.2 },
};
/** The gym, and its machines. */
export const GYM = SHOP_INTERIORS.find((s) => s.kind === 'gym')!;
export const GYM_EQUIPMENT = gymEquipment(GYM.x, STOREFRONT_Z);

/** The rest of Main Street, either side of the casino's stretch. */
/**
 * Main Street's two ends, well past the shops: it runs out onto the beach in the west, and to
 * the corner of Freight Road in the east.
 */
export const MAIN_WEST = -310;
export const MAIN_EAST = 300;
const MAIN_STREET_WEST: Rect = { ...STREET, minX: MAIN_WEST, maxX: STREET.minX + 1 };
const MAIN_STREET_EAST: Rect = { ...STREET, minX: STREET.maxX - 1, maxX: MAIN_EAST };

/**
 * A side street: a road with a sidewalk either side. Maple Lane runs north off
 * Main Street's west end to Oak Street, which runs east–west across the top of
 * town; Birch Lane runs north off Oak Street, past Elm Street (which Cedar Lane
 * joins up to Oak) to Speedway Drive.
 */
export interface SideStreet {
  id: string;
  name: string;
  /** Which way the road runs: along z (north–south) or along x (east–west). */
  along: 'x' | 'z';
  /** The road's center line, across it: x for a street along z, z for one along x. */
  at: number;
  /** Where the road starts and ends along its length. */
  from: number;
  to: number;
  /** Which ends run into another street (the rest are closed off with a fence). */
  joins: { from: boolean; to: boolean };
  /** The far end opens onto somewhere else (Oak Street: the speedway's gate), so no fence. */
  openEnd?: boolean;
}
/** Every side street has the same road and sidewalks. */
export const LANE_ROAD = 14;
export const LANE_SIDEWALK = 3;
const LANE_HALF = LANE_ROAD / 2 + LANE_SIDEWALK;

/**
 * The ring road: Beach Drive down the west coast and Freight Road down the east side, between
 * Main Street and Sunset Boulevard. Every street across town runs into one or both.
 */
const BEACH_DRIVE_X = -300;
const FREIGHT_ROAD_X = 290;
const WEST_JOIN = BEACH_DRIVE_X + LANE_ROAD / 2;
const EAST_JOIN = FREIGHT_ROAD_X - LANE_ROAD / 2;
export const OAK_STREET: SideStreet = {
  id: 'oak',
  name: 'OAK ST',
  along: 'x',
  at: 110,
  from: WEST_JOIN,
  to: 46,
  joins: { from: true, to: false },
  openEnd: true,
};
export const MAPLE_STREET: SideStreet = {
  id: 'maple',
  name: 'MAPLE LN',
  along: 'z',
  at: -60,
  from: ROAD.maxZ,
  to: OAK_STREET.at - LANE_ROAD / 2,
  joins: { from: true, to: true },
};
/**
 * Speedway Drive: off the top of Birch Lane, east to the speedway's north gate. The way in
 * to Mud Run and Ridge Run (the Oval has its own gate, at the end of Oak Street).
 */
export const SPEEDWAY_DRIVE_Z = 185;
/** Ash Street, across the top of town. */
export const ASH_STREET_Z = 240;
export const BIRCH_STREET: SideStreet = {
  id: 'birch',
  name: 'BIRCH LN',
  along: 'z',
  at: 8,
  from: OAK_STREET.at + LANE_ROAD / 2,
  to: ASH_STREET_Z - LANE_ROAD / 2,
  joins: { from: true, to: true },
};
/** Elm Street: across the north of the new block, from Beach Drive into Birch Lane. */
export const ELM_STREET: SideStreet = {
  id: 'elm',
  name: 'ELM ST',
  along: 'x',
  at: 170,
  from: WEST_JOIN,
  to: BIRCH_STREET.at - LANE_ROAD / 2,
  joins: { from: true, to: true },
};
/** Cedar Lane: Maple Lane carried on across Oak Street, up to Elm Street. */
export const CEDAR_STREET: SideStreet = {
  id: 'cedar',
  name: 'CEDAR LN',
  along: 'z',
  at: MAPLE_STREET.at,
  from: OAK_STREET.at + LANE_ROAD / 2,
  to: ELM_STREET.at - LANE_ROAD / 2,
  joins: { from: true, to: true },
};
export const SPEEDWAY_DRIVE: SideStreet = {
  id: 'speedway',
  name: 'SPEEDWAY DR',
  along: 'x',
  at: SPEEDWAY_DRIVE_Z,
  from: BIRCH_STREET.at + LANE_ROAD / 2,
  to: SPEEDWAY.minX,
  joins: { from: true, to: false },
  openEnd: true,
};
/** Willow Lane: across the west end, from Oak Street up to Elm Street. */
export const WILLOW_STREET: SideStreet = {
  id: 'willow',
  name: 'WILLOW LN',
  along: 'z',
  at: -150,
  from: OAK_STREET.at + LANE_ROAD / 2,
  to: ELM_STREET.at - LANE_ROAD / 2,
  joins: { from: true, to: true },
};
/** Ash Street: right across town, from Beach Drive past the back of the speedway to Freight Road. */
export const ASH_STREET: SideStreet = {
  id: 'ash',
  name: 'ASH ST',
  along: 'x',
  at: ASH_STREET_Z,
  from: WEST_JOIN,
  to: EAST_JOIN,
  joins: { from: true, to: true },
};
/** Pine Lane: Willow Lane carried on across Elm Street, up to Ash Street. */
export const PINE_STREET: SideStreet = {
  id: 'pine',
  name: 'PINE LN',
  along: 'z',
  at: WILLOW_STREET.at,
  from: ELM_STREET.at + LANE_ROAD / 2,
  to: ASH_STREET_Z - LANE_ROAD / 2,
  joins: { from: true, to: true },
};
/** Sunset Boulevard: across the new north side, past the airfield and through downtown. */
export const SUNSET_STREET: SideStreet = {
  id: 'sunset',
  name: 'SUNSET BLVD',
  along: 'x',
  at: 310,
  from: MAIN_WEST,
  to: MAIN_EAST,
  joins: { from: false, to: false },
};
/** Juniper and Spruce Lanes: Birch and Pine Lanes carried on across Ash Street, up to Sunset. */
export const JUNIPER_STREET: SideStreet = {
  id: 'juniper',
  name: 'JUNIPER LN',
  along: 'z',
  at: BIRCH_STREET.at,
  from: ASH_STREET_Z + LANE_ROAD / 2,
  to: SUNSET_STREET.at - LANE_ROAD / 2,
  joins: { from: true, to: true },
};
export const SPRUCE_STREET: SideStreet = {
  id: 'spruce',
  name: 'SPRUCE LN',
  along: 'z',
  at: PINE_STREET.at,
  from: ASH_STREET_Z + LANE_ROAD / 2,
  to: SUNSET_STREET.at - LANE_ROAD / 2,
  joins: { from: true, to: true },
};
export const BEACH_DRIVE: SideStreet = {
  id: 'beach',
  name: 'BEACH DR',
  along: 'z',
  at: BEACH_DRIVE_X,
  from: ROAD.maxZ,
  to: SUNSET_STREET.at - LANE_ROAD / 2,
  joins: { from: true, to: true },
};
export const FREIGHT_ROAD: SideStreet = {
  ...BEACH_DRIVE,
  id: 'freight',
  name: 'FREIGHT RD',
  at: FREIGHT_ROAD_X,
};
/** Palm Avenue: a second way between Main Street and Oak Street, out west. */
export const PALM_AVENUE: SideStreet = {
  ...MAPLE_STREET,
  id: 'palm',
  name: 'PALM AVE',
  at: -176,
};
/** King Street: from Ash Street up into downtown. */
export const KING_STREET: SideStreet = { ...JUNIPER_STREET, id: 'king', name: 'KING ST', at: 225 };

/** The beach, off Beach Drive and the end of Main Street, down to the water's edge. */
export const BEACH: Rect = { minX: -342, maxX: -306, minZ: 8, maxZ: 304 };
/** Where the sand goes under the sea. */
export const SHORE_X = -345;
/** The pier: a boardwalk out over the water, wider at its end, where the big wheel is. */
export const PIER: Rect = { minX: -396, maxX: -338, minZ: 136, maxZ: 146 };
export const PIER_HEAD: Rect = { minX: -424, maxX: -394, minZ: 126, maxZ: 156 };
export const BIG_WHEEL = { x: -411, z: 141, r: 12 };
/** Who runs the ring toss, beside their stall. */
export const RING_KEEPER = { x: PIER_HEAD.maxX - 8.3, z: PIER_HEAD.maxZ - 3.6 };
/** The ice cream stall, across from the ring toss: its counter's `front` faces +z. */
export const ICE_CREAM = {
  ...PIER_STALL,
  x: PIER_HEAD.maxX - 5,
  front: PIER_HEAD.minZ + 3.4,
  wide: 4.4,
  deep: 2.4,
};
/** What's on the sand: palms along the back, sunshades nearer the water, lifeguards' huts. */
export const BEACH_PALMS: Circle[] = [
  56, 73, 90, 107, 124, 158, 175, 192, 209, 226, 243, 260, 277, 294,
].map((z, i) => ({ x: -313 - (i % 3) * 1.6, z, r: 0.24 }));
export const SUNSHADES: Circle[] = [
  52, 61, 70, 84, 97, 105, 116, 165, 173, 186, 199, 207, 221, 234, 247, 254, 268, 283,
].map((z, i) => ({ x: -330 + ((i * 7) % 5) * 1.5, z, r: 0.12 }));
export const LIFEGUARDS: Circle[] = [78, 180, 262].map((z) => ({ x: -335, z, r: 1.7 }));

/**
 * Chip Freight: a yard of shipping containers between Main Street's east end and the speedway.
 * You can drive the aisles between the stacks (and lose somebody in them): what isn't an aisle
 * is a stack. In from Main Street by two gates, and from Freight Road by one.
 */
export const FREIGHT_YARD: Rect = { minX: 118, maxX: 254, minZ: 46, maxZ: 77 };
const AISLE = 7;
const STACK = { long: 25, deep: 5 };
const AISLES_X = [0, 1, 2, 3, 4].map((i) => FREIGHT_YARD.minX + i * (AISLE + STACK.long));
const AISLES_Z = [0, 1, 2].map((i) => FREIGHT_YARD.minZ + i * (AISLE + STACK.deep));
export const FREIGHT_GATES: Rect[] = [
  ...[AISLES_X[1]!, AISLES_X[3]!].map((x) => ({
    minX: x,
    maxX: x + AISLE,
    minZ: STREET.maxZ - 3,
    maxZ: FREIGHT_YARD.minZ + 3,
  })),
  {
    minX: AISLES_X[4]! + AISLE - 3,
    maxX: FREIGHT_ROAD_X - LANE_HALF + 3,
    minZ: AISLES_Z[1]!,
    maxZ: AISLES_Z[1]! + AISLE,
  },
];
export const FREIGHT_AISLES: Rect[] = [
  ...AISLES_X.map((x) => ({ ...FREIGHT_YARD, minX: x, maxX: x + AISLE })),
  ...AISLES_Z.map((z) => ({
    ...FREIGHT_YARD,
    maxX: AISLES_X[4]! + AISLE,
    minZ: z,
    maxZ: z + AISLE,
  })),
];
export const CONTAINER = { long: 12.1, wide: 2.4, high: 2.6 };
/** The containers: each spot in a stack, and how many stand on it. */
export const CONTAINERS: Array<{ x: number; z: number; high: number }> = AISLES_X.slice(0, 4)
  .flatMap((x) => AISLES_Z.slice(0, 2).map((z) => ({ x: x + AISLE, z: z + AISLE })))
  .flatMap((stack, s) =>
    [0, 1, 2, 3].map((i) => ({
      x: stack.x + STACK.long * (i % 2 ? 0.75 : 0.25),
      z: stack.z + STACK.deep * (i > 1 ? 0.75 : 0.25),
      high: 1 + ((s * 5 + i * 7 + (s >> 1)) % 3),
    })),
  );

/** Warehouses: along Main Street's east end, and down the far side of Freight Road. */
export interface Warehouse extends Rect {
  height: number;
  color: string;
  /** Which way its doors face. */
  rotY: number;
}
const WAREHOUSE_COLORS = ['#8a4b3c', '#5f7388', '#9a8f7c', '#4f6f62', '#7c6a8a'];
export const WAREHOUSES: Warehouse[] = [
  ...[118, 150, 182, 214, 246, 278].map((x) => ({
    minX: x - 14,
    maxX: x + 14,
    minZ: -9,
    maxZ: STREET.minZ - 1,
    rotY: 0,
  })),
  ...[64, 100, 136, 172, 208, 244, 280].map((z) => ({
    minX: FREIGHT_ROAD_X + LANE_HALF + 1,
    maxX: FREIGHT_ROAD_X + LANE_HALF + 25,
    minZ: z - 15,
    maxZ: z + 15,
    rotY: -Math.PI / 2,
  })),
].map((w, i) => ({
  ...w,
  height: 7 + ((i * 3) % 4),
  color: WAREHOUSE_COLORS[i % WAREHOUSE_COLORS.length]!,
}));

/**
 * Chip Field, the airfield: a runway (east–west) and the apron in front of it where the
 * aircraft stand (see aircraft.ts), in off Sunset Boulevard up Airport Road. Its hangar and
 * tower stand either side of the way in.
 */
export const AIRFIELD: Rect = { minX: -200, maxX: 80, minZ: 358, maxZ: 440 };
export const AIRPORT_STREET: SideStreet = {
  id: 'airport',
  name: 'AIRPORT RD',
  along: 'z',
  at: -60,
  from: SUNSET_STREET.at + LANE_ROAD / 2,
  to: 340,
  joins: { from: true, to: false },
  openEnd: true,
};
/** From the end of the road onto the apron, between the buildings. */
export const AIRFIELD_WAY: Rect = { minX: -72, maxX: -48, minZ: 334, maxZ: 364 };
export const RUNWAY: Rect = { minX: -190, maxX: 70, minZ: 407, maxZ: 429 };
export const HANGAR: Rect = { minX: -116, maxX: -80, minZ: 338, maxZ: 356 };
export const CONTROL_TOWER = { x: -38, z: 348, r: 3, height: 19 };
/** Chip Lake, past the end of the runway, with a lighthouse on its island. */
export const LAKE = { x: 158, z: 412, r: 46 };
export const LIGHTHOUSE = { x: 164, z: 418, r: 2.4, height: 17 };

/** Downtown: office towers either side of Sunset Boulevard's east end. */
export interface Tower extends Rect {
  height: number;
  color: string;
  /** Which way its front is. */
  rotY: number;
}
const DOWNTOWN_TOWERS: Tower[] = (
  [
    [62, -1, 16, 16, 18, '#c77b58'],
    [84, -1, 18, 18, 30, '#5b7fa6'],
    [107, -1, 18, 16, 22, '#d9b37a'],
    [131, -1, 20, 18, 44, '#6a6f8f'],
    [156, -1, 18, 18, 27, '#a65f6d'],
    [179, -1, 18, 16, 36, '#4f8a8b'],
    [201, -1, 16, 16, 16, '#c9a08a'],
    [92, 1, 18, 16, 24, '#8a6fa3'],
    [115, 1, 18, 18, 38, '#7a93a8'],
    [139, 1, 20, 18, 20, '#c98a5a'],
    [163, 1, 18, 18, 32, '#5f7d6e'],
    [187, 1, 20, 16, 23, '#b56a5a'],
  ] as const
).map(([x, side, w, d, height, color]) => {
  const front = SUNSET_STREET.at + side * (LANE_HALF + 1);
  return {
    minX: x - w / 2,
    maxX: x + w / 2,
    minZ: side > 0 ? front : front - d,
    maxZ: side > 0 ? front + d : front,
    height,
    color,
    rotY: side > 0 ? Math.PI : 0,
  };
});
/**
 * Hotels and flats out along the new streets, lower than downtown: the middle of the front, how
 * wide along the street and how deep, and which way it faces.
 */
const BLOCKS: Tower[] = (
  [
    // The hotels on Beach Drive, looking out to sea.
    ...(
      [
        [57, 16, 14, '#f2a7a0'],
        [78, 16, 18, '#9fd8cf'],
        [140, 20, 22, '#f5d58c'],
        [194, 16, 13, '#b9c7f0'],
        [216, 16, 17, '#f0b7d3'],
        [263, 16, 15, '#a9dcae'],
        [286, 16, 20, '#f4c39a'],
      ] as const
    ).map(([z, w, h, color]) => [WEST_JOIN + 4, z, w, 16, h, color, -Math.PI / 2] as const),
    // Main Street's west end, both sides.
    ...(
      [
        [-284, 18, 16, '#e8d3b0'],
        [-262, 18, 12, '#d98f7a'],
        [-240, 17, 19, '#8fb5c9'],
        [-153, 16, 14, '#c9a08a'],
        [-131, 18, 20, '#7f8fb0'],
        [-110, 15, 12, '#d6b36a'],
      ] as const
    ).map(([x, w, h, color]) => [x, STREET.minZ - 1, w, 16, h, color, 0] as const),
    ...(
      [
        [-250, 18, 13, '#a3c79a'],
        [-228, 18, 17, '#c98a9a'],
        [-206, 18, 12, '#d8b48a'],
      ] as const
    ).map(([x, w, h, color]) => [x, STREET.maxZ + 1, w, 16, h, color, Math.PI] as const),
    // Ash Street, looking over the speedway.
    ...(
      [
        [62, 18, 12, '#b56a5a'],
        [86, 18, 16, '#7a93a8'],
        [110, 18, 13, '#d9b37a'],
        [134, 18, 18, '#8a6fa3'],
        [158, 18, 14, '#5f7d6e'],
        [182, 18, 17, '#c77b58'],
        [205, 16, 12, '#6a7f9f'],
        [246, 16, 15, '#c9a08a'],
        [268, 16, 13, '#7f8f6a'],
      ] as const
    ).map(
      ([x, w, h, color]) => [x, ASH_STREET_Z + LANE_HALF + 1, w, 15, h, color, Math.PI] as const,
    ),
    // And the rest of Sunset Boulevard, down to Freight Road.
    ...(
      [
        [246, 0, 26, '#5b7fa6'],
        [269, 0, 19, '#b0705a'],
        [212, Math.PI, 28, '#6a6f8f'],
        [236, Math.PI, 21, '#c98a5a'],
        [261, Math.PI, 17, '#4f8a8b'],
      ] as const
    ).map(
      ([x, turn, h, color]) =>
        [x, SUNSET_STREET.at + (turn ? 1 : -1) * (LANE_HALF + 1), 17, 16, h, color, turn] as const,
    ),
  ] as const
).map(([x, z, w, d, height, color, rotY]) => {
  // From the front, back the way it doesn't face.
  const [fx, fz] = [Math.round(Math.sin(rotY)), Math.round(Math.cos(rotY))];
  const [cx, cz] = [x - (fx * d) / 2, z - (fz * d) / 2];
  const [hx, hz] = fx ? [d / 2, w / 2] : [w / 2, d / 2];
  return { minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz, height, color, rotY };
});
export const TOWERS: Tower[] = [...DOWNTOWN_TOWERS, ...BLOCKS];
/** Downtown itself: all round the towers. */
export const DOWNTOWN: Rect = {
  minX: Math.min(...DOWNTOWN_TOWERS.map((t) => t.minX)) - 2,
  maxX: Math.max(...DOWNTOWN_TOWERS.map((t) => t.maxX)) + 2,
  minZ: Math.min(...DOWNTOWN_TOWERS.map((t) => t.minZ)),
  maxZ: Math.max(...DOWNTOWN_TOWERS.map((t) => t.maxZ)),
};
export const SIDE_STREETS: SideStreet[] = [
  MAPLE_STREET,
  OAK_STREET,
  BIRCH_STREET,
  SPEEDWAY_DRIVE,
  ELM_STREET,
  CEDAR_STREET,
  WILLOW_STREET,
  ASH_STREET,
  PINE_STREET,
  SUNSET_STREET,
  JUNIPER_STREET,
  SPRUCE_STREET,
  AIRPORT_STREET,
  BEACH_DRIVE,
  FREIGHT_ROAD,
  PALM_AVENUE,
  KING_STREET,
];

/** The streets that run into this one: where its curb is cut for them, and on which side. */
export function junctionsOn(street: SideStreet): Array<{ at: number; side: 1 | -1 }> {
  return SIDE_STREETS.filter((t) => t.along !== street.along).flatMap((t) => {
    const ends = [...(t.joins.from ? [t.from] : []), ...(t.joins.to ? [t.to] : [])];
    return ends
      .filter((end) => Math.abs(Math.abs(end - street.at) - LANE_ROAD / 2) < 0.01)
      .filter(() => t.at >= street.from && t.at <= street.to)
      .map((end) => ({ at: t.at, side: (end > street.at ? 1 : -1) as 1 | -1 }));
  });
}
/** Where side streets come out onto Main Street. */
export const MAIN_JUNCTIONS: number[] = SIDE_STREETS.filter(
  (s) => s.along === 'z' && s.from === ROAD.maxZ,
).map((s) => s.at);

/**
 * The street signs: on the corner where a street starts, and for one right across town, on the
 * first corner in the middle of it too.
 */
export const STREET_SIGNS: Array<{ name: string; x: number; z: number; rotY: number }> =
  SIDE_STREETS.flatMap((street) => {
    const spots: Array<{ x: number; z: number }> = [];
    if (street.joins.from)
      spots.push(
        streetPoint(
          street,
          street.from === ROAD.maxZ ? STREET.maxZ + 0.5 : street.from + LANE_SIDEWALK + 0.5,
          LANE_HALF - 0.5,
        ),
      );
    const j = junctionsOn(street)[0];
    if (j && street.along === 'x')
      spots.push(streetPoint(street, j.at + LANE_ROAD / 2 + 0.5, j.side * (LANE_HALF - 0.5)));
    return spots.map((p) => ({
      name: street.name,
      ...p,
      rotY: street.along === 'z' ? Math.PI / 2 : 0,
    }));
  });

/**
 * The paintball course: a fenced lot off the west end of Main Street (see paintball.ts). In
 * from Main Street's sidewalk through the gate onto the deck, where you sign up at the desk;
 * a netted gap from the deck onto the field, its bunkers to hide behind.
 */
export const PAINTBALL_LOT: Rect = { minX: -228, maxX: -170, minZ: -74, maxZ: 12 };
/** The field, inside the netting. */
export const PAINT_FIELD: Rect = {
  minX: PAINTBALL_LOT.minX + 2,
  maxX: PAINTBALL_LOT.maxX - 2,
  minZ: PAINTBALL_LOT.minZ + 2,
  maxZ: PAINTBALL_LOT.maxZ - 14,
};
/** The deck along the front, between the gate and the field. */
export const PAINT_DECK: Rect = {
  minX: PAINTBALL_LOT.minX + 2,
  maxX: PAINTBALL_LOT.maxX - 2,
  minZ: PAINTBALL_LOT.maxZ - 12,
  maxZ: PAINTBALL_LOT.maxZ - 1,
};
/** The gap in the netting from the deck onto the field. */
export const PAINT_ENTRY: Rect = {
  minX: -201,
  maxX: -197,
  minZ: PAINT_FIELD.maxZ - 1,
  maxZ: PAINT_DECK.minZ + 1,
};
/** In from Main Street's sidewalk. */
export const PAINT_GATE: Rect = {
  minX: -203,
  maxX: -195,
  minZ: PAINT_DECK.maxZ - 1,
  maxZ: STREET.minZ + 1,
};
/** The sign-up desk on the deck. */
export const PAINT_DESK = { x: -186, z: PAINTBALL_LOT.maxZ - 5.5 };

/** Cover on the field: big cans, wedges, barrels, and low walls (along x or z). */
export type PaintBunker =
  | { kind: 'can' | 'wedge' | 'barrel'; x: number; z: number; r: number }
  | { kind: 'wall'; x: number; z: number; length: number; along: 'x' | 'z' };
const FIELD_X = (PAINT_FIELD.minX + PAINT_FIELD.maxX) / 2;
const FIELD_Z = (PAINT_FIELD.minZ + PAINT_FIELD.maxZ) / 2;
/** Mirrored left to right and front to back, so no side has the better spots. */
function mirrored(b: PaintBunker): PaintBunker[] {
  const out: PaintBunker[] = [];
  for (const sx of b.x ? [1, -1] : [1])
    for (const sz of b.z ? [1, -1] : [1])
      out.push({ ...b, x: FIELD_X + sx * b.x, z: FIELD_Z + sz * b.z });
  return out;
}
export const PAINT_BUNKERS: PaintBunker[] = (
  [
    { kind: 'can', x: 0, z: 0, r: 1.6 },
    { kind: 'wedge', x: 8, z: 6, r: 1 },
    { kind: 'wedge', x: 16, z: 11, r: 1 },
    { kind: 'can', x: 10, z: 0, r: 1.1 },
    { kind: 'wall', x: 15, z: 0, length: 6, along: 'z' },
    { kind: 'wall', x: 0, z: 10, length: 6, along: 'x' },
    { kind: 'wall', x: 21, z: 8, length: 4, along: 'x' },
    { kind: 'barrel', x: 5, z: 12, r: 0.6 },
    { kind: 'barrel', x: 19, z: 3, r: 0.6 },
    { kind: 'barrel', x: 23, z: 0, r: 0.6 },
    // The far ends.
    { kind: 'wedge', x: 0, z: 18, r: 1 },
    { kind: 'can', x: 0, z: 25, r: 1.4 },
    { kind: 'wall', x: 9, z: 21, length: 6, along: 'x' },
    { kind: 'wedge', x: 20, z: 21, r: 1 },
    { kind: 'barrel', x: 5, z: 30, r: 0.6 },
    { kind: 'wall', x: 14, z: 28, length: 5, along: 'z' },
    { kind: 'can', x: 23, z: 29, r: 1.1 },
  ] as PaintBunker[]
).flatMap(mirrored);
/** How tall each kind of bunker stands (a ball aimed high enough sails over). */
const BUNKER_HEIGHT: Record<PaintBunker['kind'], number> = {
  can: 2.6,
  wedge: 2,
  barrel: 1.1,
  wall: 1.5,
};
/** What stops paint: a round thing this tall; with a `tip`, one narrowing to a point that high. */
export type PaintCover = Circle & { h: number; tip?: number };

/** A wall as a row of circles about `gap` apart, reaching `past` beyond its ends. */
function wallCircles(
  b: Extract<PaintBunker, { kind: 'wall' }>,
  r: number,
  gap: number,
  past: number,
): PaintCover[] {
  const n = Math.round(b.length / gap);
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n - 0.5) * (b.length + 2 * (past - r));
    const at = b.along === 'x' ? { x: b.x + t, z: b.z } : { x: b.x, z: b.z + t };
    return { ...at, r, h: BUNKER_HEIGHT.wall };
  });
}
/** The bunkers as they stop paint: just where they're drawn, so what looks like a hit is one. */
export const PAINT_COVER: PaintCover[] = PAINT_BUNKERS.flatMap<PaintCover>((b) => {
  if (b.kind === 'wall') return wallCircles(b, 0.5, 0.4, 0);
  const h = BUNKER_HEIGHT[b.kind];
  return [{ x: b.x, z: b.z, r: b.r, h, ...(b.kind === 'wedge' ? { tip: h } : {}) }];
});
/** The bunkers as they stop feet. */
export const PAINT_OBSTACLES: Circle[] = PAINT_BUNKERS.flatMap<Circle>((b) =>
  b.kind === 'wall' ? wallCircles(b, 0.6, 1.2, 0.3) : [{ x: b.x, z: b.z, r: b.r }],
);
/** Where players come back in after being tagged: round the edge of the field. */
export const PAINT_SPAWNS = [
  [-25, -31],
  [25, 31],
  [-25, 31],
  [25, -31],
  [0, -33],
  [0, 33],
  [-25, 0],
  [25, 0],
].map(([x, z]) => ({ x: FIELD_X + x!, z: FIELD_Z + z! }));

/**
 * Chip Range, off Oak Street (see range.ts): a firing line of lanes facing south,
 * targets popping up downrange, and the berm behind them.
 */
export const RANGE_LOT: Rect = { minX: -164, maxX: -100, minZ: 48, maxZ: 96 };
/** The firing line (its counter), the lanes along it, and where a shooter stands. */
export const RANGE_LINE_Z = 82;
export const RANGE_LANE_WIDTH = 8;
export const RANGE_LANES = Array.from({ length: 6 }, (_, i) => ({
  lane: i,
  x: RANGE_LOT.minX + 12 + i * RANGE_LANE_WIDTH,
  z: RANGE_LINE_Z + 1.6,
}));
/** Where you walk: behind the firing line, and the way in from Oak Street's sidewalk. */
export const RANGE_FLOOR: Rect = {
  minX: RANGE_LOT.minX + 2,
  maxX: RANGE_LOT.maxX - 2,
  minZ: RANGE_LINE_Z + 0.7,
  maxZ: RANGE_LOT.maxZ - 1,
};
/** The gun stand, in the corner of the yard: its counter, and where you stand to buy. */
/** Slick, who's always got work going (see missions.ts): on Oak Street's quiet sidewalk. */
export const SLICK = { x: -118, z: 100.7, rotY: 0 };
/** What he's leaning on: crates. */
export const SLICK_CRATES = [
  { x: SLICK.x - 1.35, z: SLICK.z - 0.15, r: 0.6 },
  { x: SLICK.x + 1.5, z: SLICK.z - 0.1, r: 0.5 },
];
export const GUN_STAND = { x: -107, z: 89, reach: 3 };
export const RANGE_GATE: Rect = {
  minX: -134,
  maxX: -126,
  minZ: RANGE_FLOOR.maxZ - 1,
  maxZ: OAK_STREET.at - LANE_HALF + 1,
};

/** Maple Lane in the shape the rest of the town uses: its road runs along z. */
export const MAPLE_LANE = {
  x: MAPLE_STREET.at,
  roadWidth: LANE_ROAD,
  sidewalk: LANE_SIDEWALK,
  minZ: MAPLE_STREET.from,
  maxZ: MAPLE_STREET.to,
};

/**
 * Where you can walk (and drive) on a side street: its road and sidewalks.
 * Where it joins another street it runs on across that one's sidewalk, so
 * the corners join up.
 */
export function streetArea(street: SideStreet): Rect {
  const across = { min: street.at - LANE_HALF, max: street.at + LANE_HALF };
  const along = {
    min: street.from - (street.joins.from ? LANE_SIDEWALK : 0),
    max: street.to + (street.joins.to ? LANE_SIDEWALK : 0),
  };
  return street.along === 'z'
    ? { minX: across.min, maxX: across.max, minZ: along.min, maxZ: along.max }
    : { minX: along.min, maxX: along.max, minZ: across.min, maxZ: across.max };
}
export const MAPLE_LANE_AREA: Rect = streetArea(MAPLE_STREET);
export const SIDE_STREET_AREAS: Rect[] = SIDE_STREETS.map(streetArea);

/** A point beside a street: `along` its length, `across` from its center line (+: east/north). */
export function streetPoint(street: SideStreet, along: number, across: number) {
  return street.along === 'z'
    ? { x: street.at + across, z: along }
    : { x: along, z: street.at + across };
}

/**
 * A house beside a side street. Its front door faces (sin rotY, cos rotY),
 * toward the street; `door` is the doorstep and `gate` where its path meets
 * the sidewalk.
 */
export interface House {
  id: string;
  street: string;
  x: number;
  z: number;
  rotY: number;
  color: string;
  roof: string;
  door: { x: number; z: number };
  gate: { x: number; z: number };
  /**
   * The garage built into one end of the front: which way along the street from the house's
   * middle (+1: up the street), its door (on the house front), and where a car in it parks
   * (nose out, facing the street). Later, a player's own house keeps their cars here.
   */
  garage: {
    side: 1 | -1;
    door: { x: number; z: number };
    bay: { x: number; z: number; rotY: number };
  };
  /**
   * A car of the townsfolk's: at the curb out front, or (at the few houses that are never for
   * sale: see forSale) poking out of the open garage. Or none home.
   */
  parked: 'garage' | 'curb' | null;
}
/** How far along the street the garage door's middle is from the house's. */
export const GARAGE_OFFSET = 2.6;
/** The garage door's width. */
export const GARAGE_WIDTH = 3.2;
/** A house is this wide along the street and deep away from it; its yard is in front. */
export const HOUSE_WIDTH = 9;
export const HOUSE_DEPTH = 8;
export const HOUSE_YARD = 3;
const HOUSE_COLORS = [
  ['#ffd1dc', '#c0395b'],
  ['#c9f0d6', '#2f7a50'],
  ['#ffe9a8', '#b5651d'],
  ['#cfe0ff', '#3a4f9a'],
  ['#f3d1ff', '#7b3fa0'],
  ['#ffd8b0', '#8a3b2a'],
  ['#d7f4f4', '#2b6f7a'],
] as const;
/** Where houses stand along each street, and on which side (+1: east/north). */
const HOUSE_PLOTS: Array<[SideStreet, side: 1 | -1, along: number[]]> = [
  [MAPLE_STREET, -1, [62, 76, 90]],
  [MAPLE_STREET, 1, [62, 76]],
  [OAK_STREET, -1, [-88, -40, -24, -8, 24, 38]],
  [OAK_STREET, 1, [-226, -212, -198, -184, -170, -130, -116, -102, -86, -75.5, -38, -22, 40]],
  [BIRCH_STREET, -1, [134, 148, 205, 219]],
  [BIRCH_STREET, 1, [134, 148, 162, 210, 224]],
  [CEDAR_STREET, -1, [140]],
  [CEDAR_STREET, 1, [140]],
  [ELM_STREET, -1, [-226, -212, -198, -184, -170, -130, -116, -102, -86, -76.5, -36, -20]],
  [ELM_STREET, 1, [-226, -212, -198, -184, -170, -130, -116, -102, -86, -70, -54, -38, -22]],
  [WILLOW_STREET, -1, [140]],
  [WILLOW_STREET, 1, [140]],
  [PINE_STREET, -1, [196, 212]],
  [PINE_STREET, 1, [196, 212]],
  [ASH_STREET, -1, [-226, -212, -198, -184, -170, -130, -116, -102, -86, -72, -46, -32, -18]],
  [ASH_STREET, 1, [-226, -198, -170, -130, -102, -72, -46, -18]],
];
/**
 * A few more houses, well apart, where townsfolk live for good: you can't buy these, and their
 * garage stands open with the car's nose poking out. (After the others, whose ids are by their
 * place in the list, and saved as people's addresses.)
 */
const TOWNSFOLK_PLOTS: typeof HOUSE_PLOTS = [
  [BIRCH_STREET, -1, [190]],
  [SPEEDWAY_DRIVE, 1, [40]],
  [ASH_STREET, -1, [-59]],
  [ASH_STREET, 1, [-116]],
];
/** The north side's houses: last, for the same reason. */
const NORTH_PLOTS: typeof HOUSE_PLOTS = [
  [
    SUNSET_STREET,
    -1,
    [-226, -212, -198, -184, -170, -130, -116, -102, -88, -74, -60, -46, -32, 42],
  ],
  [SUNSET_STREET, 1, [-226, -212, -198, -184, -170, -156, -142, -26, -12, 2, 16, 30, 44, 58]],
  [JUNIPER_STREET, -1, [272]],
  [JUNIPER_STREET, 1, [270]],
  [SPRUCE_STREET, -1, [275]],
  [SPRUCE_STREET, 1, [275]],
];
/** And the ones out toward the beach, after those. */
const WEST_PLOTS: typeof HOUSE_PLOTS = [
  [OAK_STREET, -1, [-254, -240, -226, -212, -198]],
  [OAK_STREET, 1, [-254, -240]],
  [ELM_STREET, -1, [-254, -240]],
  [ELM_STREET, 1, [-254, -240]],
  [ASH_STREET, -1, [-254, -240]],
  [ASH_STREET, 1, [-254, -240]],
  [SUNSET_STREET, -1, [-254, -240]],
  [SUNSET_STREET, 1, [-268, -254, -240]],
];
export const HOUSES: House[] = [...HOUSE_PLOTS, ...TOWNSFOLK_PLOTS, ...NORTH_PLOTS, ...WEST_PLOTS]
  .flatMap((row) => {
    const [street, side, spots] = row;
    return spots.map((along) => {
      const offset = LANE_HALF + HOUSE_YARD + HOUSE_DEPTH / 2;
      // Mix up which end the garage is at, and who's home with a car, by where the house is.
      const n = Math.round(Math.abs(along) + Math.abs(street.at) + (side > 0 ? 7 : 0));
      const gSide: 1 | -1 = n % 2 ? 1 : -1;
      const gAlong = along + gSide * GARAGE_OFFSET;
      const parked: House['parked'] = TOWNSFOLK_PLOTS.includes(row)
        ? 'garage'
        : n % 5 === 1 || n % 5 === 3
          ? 'curb'
          : null;
      // Facing back across the yard to the street.
      const rotY =
        street.along === 'z' ? (side === 1 ? -Math.PI / 2 : Math.PI / 2) : side === 1 ? Math.PI : 0;
      return {
        street: street.id,
        ...streetPoint(street, along, side * offset),
        rotY,
        door: streetPoint(street, along, side * (LANE_HALF + HOUSE_YARD - 0.4)),
        gate: streetPoint(street, along, side * (LANE_HALF - 0.6)),
        garage: {
          side: gSide,
          door: streetPoint(street, gAlong, side * (LANE_HALF + HOUSE_YARD)),
          bay: { ...streetPoint(street, gAlong, side * (LANE_HALF + HOUSE_YARD + 1.1)), rotY },
        },
        parked,
      };
    });
  })
  .map((h, i) => ({
    id: `house-${i + 1}`,
    ...h,
    color: HOUSE_COLORS[i % HOUSE_COLORS.length]![0],
    roof: HOUSE_COLORS[i % HOUSE_COLORS.length]![1],
  }));
/** Whether you can buy a house: all but the few townsfolk live in for good. */
export const forSale = (house: House): boolean => house.parked !== 'garage';

/** Chip Park, off the east end of Main Street: lawns, a fountain, a pond and benches. */
export const PARK: Rect = { minX: 56, maxX: 96, minZ: STOREFRONT_Z + 2, maxZ: 78 };
/** The trees on the grass between the speedway's fence and Freight Road. */
export const VERGE_TREES = Array.from({ length: 13 }, (_, i) => ({
  x: SPEEDWAY.maxX + 6 + (i % 2) * 5,
  z: 92 + i * 10.6,
}));

/** The park's gate from Main Street's sidewalk; hedges line the rest of its front. */
export const PARK_GATE: Rect = { minX: 72, maxX: 80, minZ: STREET.maxZ - 1, maxZ: PARK.minZ + 1 };
export const FOUNTAIN: Circle = { x: 76, z: 52, r: 2.8 };
export const POND: Circle = { x: 63, z: 68, r: 4.5 };
export const PARK_TREES: Circle[] = [
  [60, 46.5],
  [76, 63], // (behind the fountain: the grand old one, with a heart cut in it)
  [89, 46.5],
  [92, 50],
  [86, 60],
  [92, 70],
  [72, 72],
  [82, 74],
  [60, 56],
].map(([x, z], i) => ({ x: x!, z: z!, r: i === 1 ? 1.45 : 0.7 }));

/** A two-seat park bench: like a couch, but outdoors. (`solid`: what walkers go round.) */
function bench(n: number, origin: { x: number; z: number; rotY: number }) {
  const c = couch(n, origin);
  return {
    origin,
    seats: c.seats.map((s) => ({
      ...s,
      id: `bench-${n}-${s.id.split('-').pop()}`,
      kind: 'bench' as const,
      height: 0.55,
    })),
    obstacles: c.obstacles.map((o) => ({ ...o, r: 0.6 })),
    // All of it, arms and back and all, and half a critter's width more.
    solid: [-0.85, -0.3, 0.3, 0.85].map((lx) => ({ ...localPoint(origin, lx, -0.06), r: 0.76 })),
  };
}
/** Benches round the fountain, facing it. */
const BENCHES = [0, 1, 2, 3].map((i) => {
  const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
  const d = 6;
  // Facing the fountain: rotY points the seat's front at its center.
  return bench(i + 1, {
    x: FOUNTAIN.x + Math.sin(a) * d,
    z: FOUNTAIN.z + Math.cos(a) * d,
    rotY: a + Math.PI,
  });
});

/** A street lamp: a post, with its arm reaching out over the road toward (ax, az). */
export interface StreetLamp extends Circle {
  ax: number;
  az: number;
}
/** Lamp posts along both sidewalks of Main Street, and along the side streets. */
export const STREET_LAMPS: StreetLamp[] = [
  ...[
    -286, -268, -250, -232, -214, -192, -160, -144, -128, -113, -98, -84, -70, -42, -28, -14, 14,
    28, 42, 56, 70, 84, 98, 114, 132, 146, 166, 184, 204, 230, 248, 266,
  ].flatMap((x) => [
    // None on the near side either end of the valet drive: cars sweep in there.
    ...(Math.abs(x) === 14 ? [] : [{ x, z: ROAD.minZ - 0.8, r: 0.35, ax: 0, az: 1 }]),
    { x, z: ROAD.maxZ + 0.8, r: 0.35, ax: 0, az: -1 },
  ]),
  ...(
    [
      [MAPLE_STREET, [40, 54, 68, 82, 96]],
      [OAK_STREET, [-276, -247, -219, -205, -177, -120, -90, -76, -48, -32, -16, 0, 26, 38]],
      [BIRCH_STREET, [124, 140, 156, 200, 216]],
      [ELM_STREET, [-276, -247, -219, -205, -177, -120, -90, -76, -46, -28, -12]],
      [CEDAR_STREET, [128, 152]],
      [WILLOW_STREET, [128, 152]],
      [PINE_STREET, [190, 220]],
      [
        ASH_STREET,
        [
          -276, -247, -219, -205, -177, -120, -94, -59, -25, 24, 50, 74, 98, 122, 146, 170, 194,
          257,
        ],
      ],
      [
        SUNSET_STREET,
        [-276, -247, -205, -177, -123, -95, -39, 23, 73, 96, 119, 143, 167, 191, 248, 270],
      ],
      [BEACH_DRIVE, [54, 70, 88, 128, 152, 188, 205, 222, 258, 274, 290]],
      [FREIGHT_ROAD, [54, 82, 118, 154, 190, 222, 262, 288]],
      [PALM_AVENUE, [52, 70, 88]],
      [KING_STREET, [262, 286]],
    ] as const
  ).flatMap(([street, spots]) =>
    spots.flatMap((along) =>
      ([-1, 1] as const).map((side) => {
        const arm = streetPoint(street, 0, -side);
        return {
          ...streetPoint(street, along, side * (LANE_ROAD / 2 + 0.8)),
          r: 0.35,
          ax: street.along === 'z' ? arm.x - street.at : 0,
          az: street.along === 'x' ? arm.z - street.at : 0,
        };
      }),
    ),
  ),
].filter(
  // (None where another street joins: that's the middle of the road.)
  (l) =>
    !SIDE_STREET_AREAS.some(
      (r) => l.x > r.minX - 0.5 && l.x < r.maxX + 0.5 && l.z > r.minZ - 0.5 && l.z < r.maxZ + 0.5,
    ),
);

/**
 * Benches on the side streets' sidewalks, backs to the yards, facing the
 * road: somewhere to sit and read the paper. (Clear of the lamps, driveways and mailboxes.)
 */
const SIDEWALK_BENCHES = (
  [
    [MAPLE_STREET, -1, 51],
    [MAPLE_STREET, 1, 86],
    [OAK_STREET, -1, -79],
    [OAK_STREET, 1, -29],
    [OAK_STREET, -1, 4],
    [OAK_STREET, 1, 34],
    [BIRCH_STREET, -1, 152],
    [BIRCH_STREET, 1, 144],
    [ELM_STREET, -1, -80.5],
    [ELM_STREET, 1, -31],
    [OAK_STREET, 1, -191],
    [ELM_STREET, -1, -208],
    [ASH_STREET, -1, -123],
    [ASH_STREET, 1, -56],
    [WILLOW_STREET, -1, 134],
    [PINE_STREET, 1, 204],
    [ELM_STREET, 1, -191],
    [ASH_STREET, 1, -184],
  ] as const
).map(([street, side, along], i) => {
  const at = streetPoint(street, along, side * (LANE_HALF - 0.7));
  // Facing the road: rotY points the seat's front across the street.
  const rotY =
    street.along === 'z' ? (side === 1 ? -Math.PI / 2 : Math.PI / 2) : side === 1 ? Math.PI : 0;
  return bench(BENCHES.length + i + 1, { ...at, rotY });
});
/** Every bench in town: round the fountain and along the sidewalks. */
export const TOWN_BENCHES = [...BENCHES, ...SIDEWALK_BENCHES];

/**
 * The car dealership, on the casino's side of Main Street to the east: a
 * showroom behind the hedge, with its door onto the near sidewalk.
 */
export const DEALERSHIP = { x: 62, width: 24, minZ: -4, maxZ: STREET.minZ - 1.25 };
/** The showroom you can walk round, and the way in from the sidewalk. */
export const SHOWROOM: Rect = { minX: 50.6, maxX: 73.4, minZ: -3.4, maxZ: DEALERSHIP.maxZ - 0.4 };
export const SHOWROOM_DOOR: Rect = {
  minX: DEALERSHIP.x - 1.5,
  maxX: DEALERSHIP.x + 1.5,
  minZ: SHOWROOM.maxZ - 0.5,
  maxZ: STREET.minZ + 0.5,
};
/** The salesman's desk, facing the door; he stands behind it. */
export const SALES_DESK = { x: DEALERSHIP.x, z: -0.6, rotY: 0 };
/** The cars on show, two down each side of the room. */
export const SHOW_CARS = [
  { model: 'roadster', color: '#e8414b', x: 54.6, z: 9.8, rotY: 0.75 },
  { model: 'pickup', color: '#2fae64', x: 54.6, z: 1.6, rotY: 0.95 },
  { model: 'bubble', color: '#6fd3ff', x: 69.4, z: 9.8, rotY: -0.75 },
  { model: 'sedan', color: '#ffc83d', x: 69.4, z: 1.6, rotY: -0.95 },
] as const;
/** Where each one's price is up: on a stand by the aisle. */
export const showStand = (car: { x: number; z: number }) => ({
  x: car.x + Math.sign(DEALERSHIP.x - car.x) * 3.1,
  z: car.z + 2.1,
});
/** Somewhere to sit and think it over, against each side wall between the cars. */
export const SHOW_SOFAS = [
  { x: 51, z: 5.7, rotY: Math.PI / 2 },
  { x: 73, z: 5.7, rotY: -Math.PI / 2 },
];

/**
 * Chip Customs, the mod shop next door to Chip Motors: you drive in through its middle door
 * (across the near sidewalk), and it puts new plates on a car you stole so it's yours.
 */
export const MOD_SHOP: Rect = { minX: 78.5, maxX: 97.5, minZ: 1, maxZ: STREET.minZ - 1.25 };
/** Its open bay, out over the edge of the sidewalk (so a car can be on both at once). */
export const MOD_SHOP_BAY: Rect = { minX: 84.6, maxX: 91.4, minZ: 3, maxZ: STREET.minZ + 3 };
/** Where they work on your car, and how near its middle must be. */
export const MOD_SHOP_SPOT = { x: 88, z: 8.5 };
export const MOD_SHOP_REACH = 4.5;

/**
 * The valet lot: a paved lot west of the food court, opening onto the near
 * sidewalk, with a row of bays along its back where valets park guests' cars.
 */
// It runs on across the sidewalk (like a side street's corner) so a car can be on both at once.
export const VALET_LOT: Rect = { minX: -80, maxX: -49, minZ: 3, maxZ: STREET.minZ + 3 };
/**
 * The valet drive: a half circle that sweeps in off Main Street to the casino's front doors
 * and back out again, like a hotel's. It's paved across the near sidewalk (cars may drive
 * there anyway): an ellipse centered on the near curb, of which only the casino's half shows.
 */
export const VALET_DRIVE = { x: 0, z: ROAD.minZ, rx: 16, rz: 4.8 };
/** The gap in the hedge down the middle of it, in line with the doors: half its width. */
export const VALET_GAP = 1.9;
/** The valet stand, by the front doors (guests wait here for their cars). */
export const VALET_STAND = { x: -7.5, z: STREET.minZ + 1.0 };
/** The job board, on the other side of the front doors. */
export const JOB_BOARD = { x: 7.5, z: STREET.minZ + 0.7 };

/**
 * The post office, on Oak Street's south side, looking up Birch Lane: the building, its
 * forecourt out to the sidewalk (with a job board by the door, for signing on as a mail
 * carrier), and a bay down its east side where a mail carrier's truck waits.
 */
export const POST_OFFICE: Rect = { minX: -1, maxX: 13, minZ: 87, maxZ: 98 };
export const POST_OFFICE_YARD: Rect = {
  minX: POST_OFFICE.minX,
  maxX: 19.5,
  minZ: POST_OFFICE.maxZ,
  maxZ: OAK_STREET.at - LANE_HALF + 0.5,
};
export const POST_OFFICE_BAY: Rect = {
  minX: 14,
  maxX: 19.5,
  minZ: 86,
  maxZ: POST_OFFICE_YARD.maxZ,
};
/**
 * Where a car can drive out of the bay: on across the sidewalk into Oak Street's road (a car
 * must fit wholly in one drivable area, so the bay alone would stop it at the sidewalk).
 */
export const POST_OFFICE_DRIVE: Rect = {
  ...POST_OFFICE_BAY,
  maxZ: OAK_STREET.at - LANE_ROAD / 2 + 2,
};
/** The mouth of the bay, flared so a car can turn out of it either way. */
export const POST_OFFICE_MOUTH: Rect = {
  minX: POST_OFFICE_BAY.minX - 2.5,
  maxX: POST_OFFICE_BAY.maxX + 1.5,
  minZ: POST_OFFICE_YARD.minZ + 1,
  maxZ: OAK_STREET.at - LANE_ROAD / 2 + 2,
};
/** Where the mail truck waits: in the bay, nose out to Oak Street. */
export const MAIL_TRUCK_SPOT = { x: 16.75, z: 92, rotY: 0 };
/** The post office's job board, by its door. */
export const POST_BOARD = { x: POST_OFFICE.minX + 2.5, z: POST_OFFICE.maxZ + 0.6 };

/** The jackpot slot machines line the High Roller Room's far wall. */
const JACKPOT_SLOT_Z = [-1.5, 0.5, 2.5, 4.5];

const TABLES: TableLayout[] = [
  // Hold'em: minBet = big blind, maxBet = max buy-in
  {
    id: 'poker-1',
    game: 'holdem',
    name: "Friendly Hold'em",
    stakes: { minBet: 10, maxBet: 1000 },
    x: 0,
    z: -7,
    rotY: 0,
    seats: 6,
    interactRadius: 4.6,
  },
  {
    id: 'poker-2',
    game: 'holdem',
    name: "High Stakes Hold'em",
    stakes: { minBet: 50, maxBet: 5000 },
    x: -5,
    z: 6,
    rotY: 0,
    seats: 6,
    interactRadius: 4.6,
  },
  {
    id: 'blackjack-1',
    game: 'blackjack',
    name: 'Blackjack',
    stakes: { minBet: 10, maxBet: 500 },
    x: -11,
    z: -2,
    rotY: 0,
    seats: 4,
    interactRadius: 4.2,
  },
  {
    id: 'blackjack-2',
    game: 'blackjack',
    name: 'High Limit Blackjack',
    stakes: { minBet: 100, maxBet: 5000 },
    x: -12,
    z: 8,
    rotY: 0,
    seats: 4,
    interactRadius: 4.2,
  },
  {
    id: 'roulette-1',
    game: 'roulette',
    name: 'Roulette',
    stakes: { minBet: 1, maxBet: 500 },
    x: 11,
    z: -2,
    rotY: 0,
    seats: 4,
    interactRadius: 4.2,
  },
  ...[4.5, 6.5, 8.5, 10.5].map((z, i): TableLayout => ({
    id: `slots-${i + 1}`,
    game: 'slots',
    name: i < 2 ? 'Penny Slots' : 'High Limit Slots',
    stakes: i < 2 ? { minBet: 1, maxBet: 50 } : { minBet: 10, maxBet: 500 },
    x: 17.6,
    z,
    rotY: -Math.PI / 2,
    seats: 1,
    interactRadius: 2,
  })),
  // The Games Floor
  {
    id: 'craps-1',
    game: 'craps',
    name: 'Craps',
    stakes: { minBet: 5, maxBet: 500 },
    x: 6,
    z: 3,
    rotY: 0,
    seats: 6,
    interactRadius: 4.8,
    level: 1,
  },
  // The race book, in the Games Floor's back-left corner: bets on Chip Downs
  {
    id: 'horses-1',
    game: 'horses',
    name: 'Chip Downs Race Book',
    stakes: { minBet: 5, maxBet: 1000 },
    x: -11,
    z: -12.6,
    rotY: 0,
    seats: 4,
    interactRadius: 4.2,
    level: 1,
  },
  // The betting window at Chip Downs, by the track: the same races as the race book.
  {
    id: 'horses-2',
    game: 'horses',
    name: 'Track Window',
    stakes: { minBet: 5, maxBet: 1000 },
    x: DOWNS_WINDOW.x,
    z: DOWNS_WINDOW.z,
    rotY: 0,
    seats: 4,
    interactRadius: 4.2,
  },
  // Prize wheels against the Games Floor's right-hand wall
  ...[-5, 7].map((z, i): TableLayout => ({
    id: `wheel-${i + 1}`,
    game: 'wheel',
    name: i === 0 ? 'Prize Wheel' : 'Big Prize Wheel',
    stakes: i === 0 ? { minBet: 10, maxBet: 250 } : { minBet: 100, maxBet: 2500 },
    x: 16.9,
    z,
    rotY: -Math.PI / 2,
    seats: 1,
    interactRadius: 3,
    level: 1,
  })),
  // Plinko boards on the same wall: one between the wheels, one toward the back
  ...[1, -10.2].map((z, i): TableLayout => ({
    id: `plinko-${i + 1}`,
    game: 'plinko',
    name: i === 0 ? 'Plinko' : 'High Roller Plinko',
    stakes: i === 0 ? { minBet: 1, maxBet: 100 } : { minBet: 25, maxBet: 1000 },
    x: 16.9,
    z,
    rotY: -Math.PI / 2,
    seats: 1,
    interactRadius: 3,
    level: 1,
  })),
  // The High Roller Room (ids kept from when these were upstairs, so stats carry over)
  {
    id: 'poker-3',
    game: 'holdem',
    name: "VIP Hold'em",
    stakes: { minBet: 100, maxBet: 10000 },
    x: 26.5,
    z: -8.5,
    rotY: 0,
    seats: 6,
    interactRadius: 4.6,
  },
  {
    id: 'blackjack-3',
    game: 'blackjack',
    name: 'VIP Blackjack',
    stakes: { minBet: 250, maxBet: 10000 },
    x: 35,
    z: -8.5,
    rotY: 0,
    seats: 4,
    interactRadius: 4.2,
  },
  {
    id: 'roulette-2',
    game: 'roulette',
    name: 'VIP Roulette',
    stakes: { minBet: 10, maxBet: 2000 },
    x: 28,
    z: 1.5,
    rotY: 0,
    seats: 4,
    interactRadius: 4.2,
  },
  ...JACKPOT_SLOT_Z.map((z, i): TableLayout => ({
    id: `slots-${i + 5}`,
    game: 'slots',
    name: 'Jackpot Slots',
    stakes: { minBet: 25, maxBet: 1000 },
    x: HIGH_ROLLER.bounds.maxX - 0.4,
    z,
    rotY: -Math.PI / 2,
    seats: 1,
    interactRadius: 2,
  })),
];

/**
 * Where a table's dealer stands (in area coordinates), facing the players, or
 * null for machines that don't have one. In each table's own space: behind the
 * oval for Hold'em, behind the straight edge for blackjack, beside the wheel
 * for roulette, and the stickman across the craps table from the players.
 */
export function dealerSpot(t: TableLayout): { x: number; z: number; rotY: number } | null {
  const local = {
    holdem: [0, -2.15],
    blackjack: [0, -1.45],
    roulette: [-1.45, -1.75],
    craps: [0, -2.05],
    horses: [0, -0.95],
  } as const;
  if (t.game === 'slots' || t.game === 'wheel' || t.game === 'plinko') return null;
  const [lx, lz] = local[t.game];
  return { ...localPoint(t, lx, lz), rotY: t.rotY };
}

/** Dealers are solid: nobody walks through them. */
const DEALERS: Circle[] = TABLES.flatMap((t) => {
  const spot = dealerSpot(t);
  return spot ? [{ x: spot.x, z: spot.z, r: 0.55, ...(t.level ? { level: t.level } : {}) }] : [];
});

/** A solid strip along the inside of an area's edge, where a wall or a hedge stands on it. */
const edge = (r: Rect, side: keyof Rect, thick = 0.1): Solid =>
  side === 'minX'
    ? { ...r, maxX: r.minX + thick }
    : side === 'maxX'
      ? { ...r, minX: r.maxX - thick }
      : side === 'minZ'
        ? { ...r, maxZ: r.minZ + thick }
        : { ...r, minZ: r.maxZ - thick };

/** Chairs are solid: you walk round them, and sit in them from beside. */
const CHAIRS: Circle[] = [
  ...TABLES.flatMap((t) =>
    seatSpots(t).map((s) => ({ ...s, r: 0.55, ...(t.level ? { level: t.level } : {}) })),
  ),
  ...CAFE_SEATS.map((s) => ({ x: s.x, z: s.z, r: 0.5 })),
  ...barStools(BAR).map((s) => ({ x: s.x, z: s.z, r: 0.5 })),
];

/** Solid boxes round the casino, its shops and the town (see `AreaLayout.solids`). */
const SOLIDS: Solid[] = [
  // The bar's counter, the cashier's, and the couches.
  { minX: -19, maxX: -16.7, minZ: -11.7, maxZ: -4.3 },
  { minX: 8.2, maxX: 13.8, minZ: -14, maxZ: -11.7 },
  ...COUCHES.map((c) => boxAt(c.origin, [-1.55, 1.55], [-0.55, 0.5])),
  ...[...VIP_COUCHES, ...BALCONY_COUCHES].map((c) =>
    boxAt(c.origin, [-1.55, 1.55], [-0.55, 0.5], 1),
  ),
  // The food stalls: from the front of the counter back to the wall.
  ...FOOD_STALL_SPOTS.map((s) => boxAt(s, [-2.2, 2.2], [-1.4, 0.52])),
  // Upstairs: the craps table, the counters of the race book and the sportsbook, the plinko
  // boards. And the race book's twin, the window at Chip Downs.
  { minX: 2.8, maxX: 9.2, minZ: 1.6, maxZ: 4.4, level: 1 },
  { minX: -14, maxX: -8, minZ: -14, maxZ: -12.2, level: 1 },
  { minX: SPORTSBOOK.x - 1.9, maxX: SPORTSBOOK.x + 1.9, minZ: -14, maxZ: -12.7, level: 1 },
  ...TABLES.filter((t) => t.game === 'plinko').map((t) => ({
    minX: t.x - 0.3,
    maxX: BUILDING.maxX,
    minZ: t.z - 1.6,
    maxZ: t.z + 1.6,
    level: 1,
  })),
  {
    minX: DOWNS_WINDOW.x - 3.2,
    maxX: DOWNS_WINDOW.x + 3.2,
    minZ: DOWNS_WINDOW.z - 1.1,
    maxZ: DOWNS_WINDOW.z + 0.6,
  },
  // The car showroom: the desk (and behind it, where only the salesman goes), and the sofas.
  { minX: SALES_DESK.x - 1.7, maxX: SALES_DESK.x + 1.7, minZ: -4, maxZ: 0 },
  ...SHOW_SOFAS.map((s) => boxAt(s, [-1, 1], [-0.45, 0.45])),
  // The shops: counters, and the store's shelves and fridge.
  ...SHOP_INTERIORS.map((s) => boxAt({ ...s.counter, rotY: 0 }, [-1.7, 1.7], [-0.45, 1.7])),
  ...SHOP_INTERIORS.filter((s) => s.kind === 'mart').flatMap((s) => [
    ...[-2.6, -0.2].map((dx) =>
      boxAt({ x: s.x + dx, z: STOREFRONT_Z, rotY: 0 }, [-0.42, 0.42], [1.1, 3.75]),
    ),
    boxAt({ x: s.x - 4.8, z: STOREFRONT_Z, rotY: 0 }, [-0.6, 0.7], [1.1, 5.4]),
  ]),
  // The boards by the casino's doors and the post office's.
  ...[JOB_BOARD, POST_BOARD].map((b) => boxAt({ ...b, rotY: 0 }, [-1.2, 1.2], [-0.2, 0.2])),
  // The valet drive's hedge, either side of the gap in line with the doors; the lot's fence.
  ...[-1, 1].map((s) =>
    boxAt({ ...VALET_DRIVE, rotY: 0 }, s < 0 ? [-5.3, -VALET_GAP] : [VALET_GAP, 5.3], [-0.9, 1]),
  ),
  edge(VALET_LOT, 'minZ'),
  edge({ ...VALET_LOT, maxZ: STREET.minZ }, 'minX'),
  edge({ ...VALET_LOT, maxZ: STREET.minZ }, 'maxX'),
  // The park's hedges, and the piers of its gate.
  edge(PARK, 'minX'),
  edge(PARK, 'maxX'),
  edge(PARK, 'maxZ'),
  edge({ ...PARK, maxX: PARK_GATE.minX }, 'minZ'),
  edge({ ...PARK, minX: PARK_GATE.maxX }, 'minZ'),
  ...[PARK_GATE.minX - 0.3, PARK_GATE.maxX + 0.3].map((x) =>
    boxAt({ x, z: PARK.minZ - 0.9, rotY: 0 }, [-0.48, 0.48], [-0.48, 0.48]),
  ),
  // The post office: its front, and the fence down the far side of its bay.
  { ...POST_OFFICE, maxZ: POST_OFFICE.maxZ + 0.1 },
  { minX: POST_OFFICE_BAY.maxX - 0.2, maxX: 20, minZ: POST_OFFICE_BAY.minZ, maxZ: 99.9 },
  // Chip Range: its counter, and the partitions between the lanes.
  {
    minX: RANGE_LOT.minX,
    maxX: RANGE_LOT.maxX,
    minZ: RANGE_LINE_Z - 0.35,
    maxZ: RANGE_LINE_Z + 0.35,
  },
  ...Array.from({ length: RANGE_LANES.length + 1 }, (_, i) =>
    boxAt(
      { x: RANGE_LANES[0]!.x + (i - 0.5) * RANGE_LANE_WIDTH, z: RANGE_LINE_Z, rotY: 0 },
      [-0.08, 0.08],
      [-0.2, 2.2],
    ),
  ),
  // The speedway's tire wall, open at its gates.
  ...(() => {
    const { minX, maxX, minZ, maxZ } = SPEEDWAY;
    const west = { minX: minX - 1.15, maxX: minX + 0.15 };
    const [a, b] = [SPEEDWAY_GATE, SPEEDWAY_NORTH_GATE];
    return [
      { ...west, minZ, maxZ: a.minZ - 0.3 },
      { ...west, minZ: a.maxZ + 0.3, maxZ: b.minZ - 0.3 },
      { ...west, minZ: b.maxZ + 0.3, maxZ },
      edge(SPEEDWAY, 'maxX', 0.15),
      edge({ minX, maxX, minZ, maxZ }, 'minZ', 0.15),
      edge({ minX, maxX, minZ, maxZ }, 'maxZ', 0.15),
    ];
  })(),
];

/** How far a body keeps from a thin post: its own half width, and the post's. */
export const POST_ROOM = 0.64;

/**
 * Posts: the street signs on their corners, the valet's sign, the start gantries, the
 * speedway's lamps, and either side of the range's gate.
 */
export const SIGN_POSTS: Circle[] = (
  [
    ...STREET_SIGNS.map(({ x, z }) => [x, z] as const),
    // The valet's.
    [-17.55, 36.75],
    [53.5, 126],
    [68.5, 126],
    [142.5, 134],
    [157.5, 134],
    [134, 112.1],
    [43.3, 102.3],
    [44.6, 120.1],
    [44.6, 100.1],
    [RANGE_GATE.minX, RANGE_LOT.maxZ],
    [RANGE_GATE.maxX, RANGE_LOT.maxZ],
  ] as const
).map(([x, z]) => ({ x, z, r: POST_ROOM }));

/** A junction with traffic lights, and which ways traffic comes into it (heading +x, -x, +z, -z). */
export interface SignalCrossing {
  x: number;
  z: number;
  /** Half the width of the road along x, and of the one along z. */
  halfX: number;
  halfZ: number;
  ways: Array<{ along: 'x' | 'z'; dir: 1 | -1 }>;
}
const WAYS = {
  east: { along: 'x', dir: 1 },
  west: { along: 'x', dir: -1 },
  up: { along: 'z', dir: 1 },
  down: { along: 'z', dir: -1 },
} as const;
const MAIN_MIDDLE = (ROAD.minZ + ROAD.maxZ) / 2;
export const SIGNAL_CROSSINGS: SignalCrossing[] = (
  [
    [MAPLE_STREET.at, MAIN_MIDDLE, ['east', 'west', 'down']],
    [MAPLE_STREET.at, OAK_STREET.at, ['east', 'west', 'up', 'down']],
    [WILLOW_STREET.at, OAK_STREET.at, ['east', 'west', 'down']],
    [PINE_STREET.at, ELM_STREET.at, ['east', 'west', 'up', 'down']],
    [BIRCH_STREET.at, ASH_STREET.at, ['east', 'west', 'up', 'down']],
    [PINE_STREET.at, ASH_STREET.at, ['east', 'west', 'up', 'down']],
    [BEACH_DRIVE.at, OAK_STREET.at, ['west', 'up', 'down']],
    [FREIGHT_ROAD.at, ASH_STREET.at, ['east', 'up', 'down']],
    [KING_STREET.at, SUNSET_STREET.at, ['east', 'west', 'up']],
  ] as const
).map(([x, z, ways]) => ({
  x,
  z,
  halfX: z === MAIN_MIDDLE ? (ROAD.maxZ - ROAD.minZ) / 2 : LANE_ROAD / 2,
  halfZ: LANE_ROAD / 2,
  ways: ways.map((w) => WAYS[w]),
}));
/** The posts the lights hang from: on the far right-hand corner, for each way in. */
export const SIGNAL_POSTS = SIGNAL_CROSSINGS.flatMap((s) =>
  s.ways.map(({ along, dir }) => {
    // Right of (fx, fz) is (-fz, fx).
    const [fx, fz] = along === 'x' ? [dir, 0] : [0, dir];
    const [sx, sz] = [fx - fz, fz + fx];
    return {
      crossing: s,
      along,
      dir,
      x: s.x + sx * (s.halfZ + 0.8),
      z: s.z + sz * (s.halfX + 0.8),
      r: 0.25,
    };
  }),
);

/** What stands along the curbs: you walk round it, and cars crash into it. */
export type CurbKind = 'hydrant' | 'bin' | 'news' | 'meter' | 'mailbox' | 'pole' | 'palm';
export interface CurbThing extends Circle {
  kind: CurbKind;
  /** Which way its front is: at the sidewalk, or the road for a meter. */
  rotY: number;
  /** How far a body keeps from its middle. */
  room: number;
}
const CURB_SIZE: Record<CurbKind, { r: number; room: number }> = {
  hydrant: { r: 0.25, room: 0.68 },
  bin: { r: 0.32, room: 0.76 },
  news: { r: 0.32, room: 0.76 },
  meter: { r: 0.12, room: 0.58 },
  mailbox: { r: 0.35, room: 0.8 },
  pole: { r: 0.18, room: POST_ROOM },
  palm: { r: 0.24, room: 0.68 },
};
/** How far in from the edge of the road they stand. */
const CURB_IN = 0.62;
const onMain = (kind: CurbKind, side: 'near' | 'far', x: number): CurbThing => ({
  kind,
  x,
  z: side === 'near' ? ROAD.minZ - CURB_IN : ROAD.maxZ + CURB_IN,
  rotY: (side === 'near') === (kind === 'meter') ? 0 : Math.PI,
  ...CURB_SIZE[kind],
});
/** Along Main Street: clear of the valet's drive and lot, the car dealer's and the mod shop. */
const MAIN_CURBS: CurbThing[] = [
  ...[-91, -77, -49.5, -38.5, -16.5, 16.5, 38.5, 49.5, 63, 91].map((x) => onMain('palm', 'far', x)),
  ...[-91, -35, -21, 21, 34, 49, 77].map((x) => onMain('palm', 'near', x)),
  ...[-46, -36.3, -31.5, -24.5, 20, 24.5, 31.5, 36.3, 45.5].map((x) => onMain('meter', 'far', x)),
  ...[-33, 26, 52.5].map((x) => onMain('hydrant', 'far', x)),
  ...[-26.2, 12.4, 40.4, 82].map((x) => onMain('bin', 'far', x)),
  ...[-40.4, 18.3, 43.8].map((x) => onMain('news', 'far', x)),
  onMain('mailbox', 'far', -10.6),
  // Palms out to the beach, and what there is along the warehouses.
  ...[-278, -259, -241, -223, -205, -152, -136, -120].map((x) => onMain('palm', 'far', x)),
  ...[-277, -259, -241, -223, -182, -152, -136, -120].map((x) => onMain('palm', 'near', x)),
  ...[-245, -140, 140, 194].map((x) => onMain('hydrant', 'far', x)),
  ...[-264, -218, 176].map((x) => onMain('bin', 'far', x)),
  ...[122, 158, 174, 212, 238].map((x) => onMain('pole', 'near', x)),
  ...[-26, 30.2].map((x) => onMain('bin', 'near', x)),
  onMain('hydrant', 'near', 24),
  onMain('news', 'near', 32),
];
/** And along the side streets, in front of the houses, wherever there's a gap for them. */
const LANE_CURBS: CurbThing[] = SIDE_STREETS.flatMap((street, s) =>
  ([-1, 1] as const).flatMap((side) => {
    const homes = HOUSES.filter((h) => h.street === street.id).map((h) => {
      const spot = (p: { x: number; z: number }) => (street.along === 'x' ? p.x : p.z);
      return { h, gate: spot(h.gate), drive: spot(h.garage.door) };
    });
    const mine = homes.filter(({ h }) => {
      const across = street.along === 'x' ? h.z - street.at : h.x - street.at;
      return Math.sign(across) === side;
    });
    const at = (along: number) => streetPoint(street, along, side * (LANE_ROAD / 2 + CURB_IN));
    const inTheWay = [
      ...STREET_LAMPS,
      ...SIDEWALK_BENCHES.map((b) => b.origin),
      ...SIGN_POSTS,
      ...SIGNAL_POSTS,
    ];
    const free = (along: number) =>
      along > street.from + 5 &&
      along < street.to - 5 &&
      mine.some((m) => Math.abs(m.gate - along) < 8) &&
      mine.every(
        (m) => Math.abs(m.gate - along) > 1.7 && Math.abs(m.drive - along) > GARAGE_WIDTH / 2 + 1.1,
      ) &&
      SIDE_STREETS.every((o) => o.along === street.along || Math.abs(o.at - along) > 12) &&
      inTheWay.every((o) => Math.hypot(o.x - at(along).x, o.z - at(along).z) > 2.4);
    const out: CurbThing[] = [];
    // (Power runs up one side only.)
    const order = (
      [
        ['pole', side === 1 ? 28 : 0, 6],
        ['hydrant', 70, 20 + side * 14],
        ['bin', 62, 40 + side * 9],
        ['mailbox', 150, 60 + side * 40],
      ] as const
    ).filter(([, every]) => every);
    for (const [kind, every, first] of order)
      for (let want = street.from + first + s; want < street.to; want += every) {
        const along = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]
          .map((d) => want + d)
          .find((a) => free(a) && out.every((o) => Math.hypot(o.x - at(a).x, o.z - at(a).z) > 2.4));
        if (along === undefined) continue;
        const rotY = street.along === 'z' ? (side * Math.PI) / 2 : side === 1 ? 0 : Math.PI;
        out.push({ kind, ...at(along), rotY, ...CURB_SIZE[kind] });
      }
    return out;
  }),
);
export const CURB_THINGS: CurbThing[] = [...MAIN_CURBS, ...LANE_CURBS];
/** And from a street lamp, by its foot. */
export const LAMP_ROOM = 0.8;

/** Smaller solid things out and about: planters, posts, the rims of the fountain and pond. */
const FIXTURES: Circle[] = [
  { ...FOUNTAIN, r: FOUNTAIN.r + 0.5 },
  { ...POND, r: POND.r + 0.35 },
  // Slick, and his crates.
  { x: SLICK.x, z: SLICK.z, r: 0.45 },
  ...SLICK_CRATES,
  // The gun stand at the range.
  ...[-1.5, -0.5, 0.5, 1.5].map((dz) => ({ x: GUN_STAND.x, z: GUN_STAND.z + dz, r: 0.9 })),
  // The lamps behind the park's benches.
  ...BENCHES.map((b) => ({ ...localPoint(b.origin, 0, -0.62), r: POST_ROOM })),
  // The cars in the showroom, their prices, and its plants.
  ...SHOW_CARS.flatMap((c) => [-1.35, 0, 1.35].map((lz) => ({ ...localPoint(c, 0, lz), r: 1.45 }))),
  ...SHOW_CARS.map((c) => ({ ...showStand(c), r: POST_ROOM })),
  { x: 51.2, z: -2.8, r: 1.1 },
  { x: 72.8, z: -2.8, r: 1.1 },
  // The post office's drop box and flagpole.
  { x: (POST_OFFICE.minX + POST_OFFICE.maxX) / 2 + 2.6, z: POST_OFFICE.maxZ + 1.4, r: 0.75 },
  { x: POST_OFFICE.maxX - 0.8, z: POST_OFFICE.maxZ + 1.4, r: POST_ROOM },
  // The clothes racks, wider than their stands.
  ...SHOP_INTERIORS.filter((s) => s.kind === 'tailor').flatMap((s) =>
    [-3.4, -0.6].map((dx) => ({ x: s.x + dx, z: STOREFRONT_Z + 2.8, r: 1.3 })),
  ),
  // Out at the speedway: the straw bales on Mud Run, the boards of best times, the start
  // gantries, and the boulders below the banks.
  ...TRACKS.dirt.bales.map((b) => ({ ...b, r: 1.1 })),
  ...BOARD_POSTS.map((p) => ({ ...p, r: POST_ROOM })),
  ...BANK_BOULDERS.map((b) => ({ ...b, r: 0.85 })),
  ...SIGN_POSTS,
  // On the beach, and the big wheel's legs on the pier.
  ...[...BEACH_PALMS, ...SUNSHADES].map((p) => ({ ...p, r: POST_ROOM })),
  ...LIFEGUARDS.map((p) => ({ ...p, r: p.r + 0.45 })),
  ...[-2.9, 0, 2.9].map((dz) => ({ x: BIG_WHEEL.x, z: BIG_WHEEL.z + dz, r: 2.4 })),
  // The stalls beside it, and whoever runs the ring toss.
  ...[-1.3, 0, 1.3].flatMap((dx) =>
    [
      { z: PIER_HEAD.minZ + 2, r: 2 },
      { z: PIER_HEAD.maxZ - 2, r: 2 },
      // (Right back to the railing, so there's no pocket behind them.)
      { z: PIER_HEAD.minZ + 0.6, r: 1.3 },
      { z: PIER_HEAD.maxZ - 0.6, r: 1.3 },
    ].map((c) => ({ x: PIER_HEAD.maxX - 5 + dx, ...c })),
  ),
  { ...RING_KEEPER, r: 0.45 },
];

export const CASINO_FLOOR: AreaLayout = {
  id: 'casino-floor',
  outdoors: true,
  name: 'Casino Floor',
  bounds: BUILDING,
  // On the far half of the crosswalk across Main Street, facing the casino: the whole front
  // in view (the camera never starts up against its front wall), and you cross over to walk
  // in. Not on the far sidewalk: that's too shallow, and the camera would end up in a shop.
  spawn: { x: 0, z: ROAD.maxZ - 3, rotY: Math.PI },
  tables: TABLES,
  stations: [
    {
      id: 'dealership',
      kind: 'dealership',
      name: 'Honest Hal',
      x: SALES_DESK.x,
      z: SALES_DESK.z + 1.2,
      rotY: 0,
      interactRadius: 2.4,
    },
    // The food court's stalls: you order standing in front of the counter.
    ...FOOD_STALL_SPOTS.map((s): StationLayout => ({
      id: `food-${s.stall}`,
      kind: 'food',
      name: FOOD_STALLS.find((f) => f.id === s.stall)!.name,
      ...localPoint(s, 0, 1.3),
      rotY: s.rotY,
      interactRadius: 2.2,
    })),
    // And the ice cream stall on the pier.
    {
      id: `food-${ICE_CREAM.id}`,
      kind: 'food',
      name: 'Pier Scoops',
      x: ICE_CREAM.x,
      z: ICE_CREAM.front + 1.2,
      rotY: 0,
      interactRadius: 2.4,
    },
    // Inside each open shop, at the counter.
    ...SHOP_INTERIORS.map((shop): StationLayout => ({
      id: shop.kind,
      kind: shop.kind,
      name: { salon: 'stylist', mart: 'clerk', tailor: 'tailor', gym: 'trainer', bank: 'teller' }[
        shop.kind
      ],
      x: shop.counter.x,
      z: shop.counter.z - 1.2,
      rotY: Math.PI,
      interactRadius: 2.2,
    })),
    // Pick a job (or quit one): beside the front doors.
    {
      id: 'job-board',
      kind: 'jobs',
      name: 'Job Board',
      x: JOB_BOARD.x,
      z: JOB_BOARD.z + 1.1,
      rotY: 0,
      interactRadius: 2.6,
    },
    {
      id: 'post-board',
      kind: 'jobs',
      name: 'Post Office',
      x: POST_BOARD.x,
      z: POST_BOARD.z + 1.1,
      rotY: 0,
      interactRadius: 2.6,
    },
    // Upstairs on the Games Floor, in the back corner across from the race book: bets on
    // real NFL games, under a big board of the odds.
    {
      id: 'sportsbook',
      kind: 'sportsbook',
      name: 'Sportsbook',
      x: SPORTSBOOK.x,
      z: SPORTSBOOK.z + 1.2,
      rotY: 0,
      interactRadius: 2.8,
      level: 1,
    },
    // Against the back wall, between the poker table and roulette.
    {
      id: 'cashier',
      kind: 'cashier',
      name: 'Cashier',
      x: 11,
      z: -12.4,
      rotY: 0,
      interactRadius: 3.2,
    },
    // Against the left wall, between the corner and Blackjack: the counter faces into the
    // room. (The front of the room is open so the camera can see in; nothing tall goes there.)
    BAR,
  ],
  solids: SOLIDS,
  obstacles: [
    ...CHAIRS,
    ...FIXTURES,
    { x: -1.4, z: -7, r: 2.2 },
    { x: 1.4, z: -7, r: 2.2 },
    { x: -6.4, z: 6, r: 2.2 },
    { x: -3.6, z: 6, r: 2.2 },
    { x: -11, z: -2, r: 2.9 },
    { x: -12, z: 8, r: 2.9 },
    // Craps on the Games Floor: a long table, so three circles along it
    { x: 4, z: 3, r: 1.6, level: 1 },
    { x: 6, z: 3, r: 1.6, level: 1 },
    { x: 8, z: 3, r: 1.6, level: 1 },
    // The betting window's counter, out at Chip Downs
    ...DOWNS_WINDOW_OBSTACLES,
    // The race book's counter
    { x: -13, z: -12.6, r: 1, level: 1 },
    // The sportsbook counter.
    ...[-1.3, 0, 1.3].map((dx) => ({ x: SPORTSBOOK.x + dx, z: SPORTSBOOK.z, r: 0.75, level: 1 })),
    { x: -11, z: -12.6, r: 1, level: 1 },
    { x: -9, z: -12.6, r: 1, level: 1 },
    // The prize wheels' stands
    { x: 17.1, z: -5, r: 1.3, level: 1 },
    { x: 17.1, z: 7, r: 1.3, level: 1 },
    // The plinko boards' stands
    { x: 17.3, z: 1, r: 1.2, level: 1 },
    { x: 17.3, z: -10.2, r: 1.2, level: 1 },
    // Roulette: one circle at each end and one in the middle, so there's no notch in the
    // long sides to stand in.
    { x: 9.6, z: -2, r: 1.7 },
    { x: 11, z: -2, r: 1.5 },
    { x: 12.4, z: -2, r: 1.7 },
    { x: 17.6, z: 4.5, r: 1 },
    { x: 17.6, z: 6.5, r: 1 },
    { x: 17.6, z: 8.5, r: 1 },
    { x: 17.6, z: 10.5, r: 1 },
    // The bar counter, and the bartender's space behind it
    { x: -18.1, z: -10.8, r: 1.3 },
    { x: -18.1, z: -8.9, r: 1.3 },
    { x: -18.1, z: -7.1, r: 1.3 },
    { x: -18.1, z: -5.2, r: 1.3 },
    // Cashier counter
    { x: 9.6, z: -12.6, r: 1.5 },
    { x: 12.4, z: -12.6, r: 1.5 },
    // Lounge couches, and the dealers behind the tables
    ...COUCHES.flatMap((c) => c.obstacles),
    ...DEALERS,
    // The High Roller Room: its tables, the jackpot slots, and the velvet rope posts
    { x: 25.1, z: -8.5, r: 2.2 },
    { x: 27.9, z: -8.5, r: 2.2 },
    { x: 35, z: -8.5, r: 2.9 },
    { x: 26.6, z: 1.5, r: 1.7 },
    { x: 28, z: 1.5, r: 1.5 },
    { x: 29.4, z: 1.5, r: 1.7 },
    ...JACKPOT_SLOT_Z.map((z) => ({ x: HIGH_ROLLER.bounds.maxX - 0.4, z, r: 1 })),
    ...VELVET_ROPE_POSTS,
    // Upstairs: the TV couches
    ...VIP_COUCHES.flatMap((c) => c.obstacles),
    ...BALCONY_COUCHES.flatMap((c) => c.obstacles),
    ...TOWN_BENCHES.flatMap((c) => c.solid),
    ...SHOP_INTERIORS.flatMap((s) => s.obstacles),
    // The paintball field's bunkers (a critter's half-width more, so you stop at their edge),
    // and the sign-up desk.
    ...PAINT_OBSTACLES.map((c) => ({ x: c.x, z: c.z, r: c.r + 0.35 })),
    { ...PAINT_DESK, r: 1.2 },
    { x: PAINT_DESK.x + 1.6, z: PAINT_DESK.z, r: 1.2 },
    // The food court: stall counters with the cook's space behind, and the café tables.
    ...FOOD_STALL_SPOTS.flatMap((s) =>
      [-1.4, 0, 1.4].flatMap((lx) => [
        { ...localPoint(s, lx, 0), r: 0.6 },
        { ...localPoint(s, lx, -1.1), r: 0.7 },
      ]),
    ),
    ...CAFE_TABLES.map((t) => ({ ...t, r: 0.85 })),
    FOUNTAIN,
    POND,
    ...PARK_TREES.map((t) => ({ ...t, r: t.r + 0.15 })),
    // The tote board's posts at Chip Downs.
    ...DOWNS_OBSTACLES.map((o) => ({ ...o, r: 0.7 })),
    // Its infield pond, the poles round the inside rail, and the finish gantry's post.
    { ...DOWNS_POND, r: DOWNS_POND.r + 0.35 },
    ...DOWNS_POLES,
    DOWNS_FINISH,
    // Potted palms at the balcony's ends
    ...[-1, 1].map((side) => ({
      x: side * (BALCONY.maxX - 0.7),
      z: (BALCONY.minZ + BALCONY.maxZ) / 2,
      r: 0.6,
      ...UP,
    })),
    // Outside: lamp posts, and parked cars (two circles each)
    // (a lamp's foot is wider than its post).
    ...STREET_LAMPS.map((l) => ({ x: l.x, z: l.z, r: LAMP_ROOM })),
    ...SIGNAL_POSTS.map((p) => ({ x: p.x, z: p.z, r: POST_ROOM })),
    ...CURB_THINGS.map((c) => ({ x: c.x, z: c.z, r: c.room })),
    // The valet stand's podium, and the job board
    { x: VALET_STAND.x, z: VALET_STAND.z, r: 0.55 },
    { x: JOB_BOARD.x, z: JOB_BOARD.z, r: 0.6 },
    { x: POST_BOARD.x, z: POST_BOARD.z, r: 0.6 },
  ],
  seats: [
    ...barStools(BAR),
    ...[...COUCHES, ...VIP_COUCHES, ...BALCONY_COUCHES, ...TOWN_BENCHES].flatMap((c) => c.seats),
    ...CAFE_SEATS,
    ...STAND_SEATS,
  ],
  tvs: [
    { id: 'tv-lounge', x: LOUNGE_X, y: 4.6, z: -14.62, rotY: 0, width: 5.2 },
    { id: 'tv-bar', x: -18.6, y: 6.1, z: -8, rotY: Math.PI / 2, width: 4 },
    { id: 'tv-right', x: 18.6, y: 4.6, z: -8, rotY: -Math.PI / 2, width: 4.6 },
    { id: 'tv-vip', x: -18.6, y: 3.6, z: 6.1, rotY: Math.PI / 2, width: 4.6, ...UP },
    // Between the VIP tables, on the High Roller Room's back wall
    { id: 'tv-wing', x: 31, y: 4.6, z: -14.62, rotY: 0, width: 4.6 },
    // On the Games Floor's back wall, beside the GAMES FLOOR sign (not over it)
    { id: 'tv-games', x: 2.5, y: 3.6, z: -14.62, rotY: 0, width: 4.6, ...UP },
  ],
  watchSpots: [
    // Behind the lounge couches
    ...[-3.1, 0, 3.1]
      .map((dx) => LOUNGE_X + dx)
      .map((x) => ({ tvId: 'tv-lounge', x, z: -9.1, rotY: Math.PI })),
    // In front of the right-hand TV
    ...[-9.8, -8.2, -6.6].map((z) => ({ tvId: 'tv-right', x: 15, z, rotY: Math.PI / 2 })),
    ...[-9, -7.2].map((z) => ({ tvId: 'tv-right', x: 13.4, z, rotY: Math.PI / 2 })),
    // Upstairs, behind the VIP couches
    ...[4.4, 6.1, 7.8].map((z) => ({ tvId: 'tv-vip', x: -11.6, z, rotY: -Math.PI / 2, ...UP })),
  ],
  floors: [
    {
      level: 0,
      name: 'Casino Floor',
      y: 0,
      holes: [],
      regions: [
        DOORWAY,
        STREET,
        HIGH_ROLLER.bounds,
        wingDoorway(BUILDING, HIGH_ROLLER),
        FOOD_COURT.bounds,
        wingDoorway(BUILDING, FOOD_COURT),
      ],
      town: [
        MAIN_STREET_WEST,
        MAIN_STREET_EAST,
        VALET_LOT,
        SHOWROOM,
        SHOWROOM_DOOR,
        MOD_SHOP_BAY,
        ...SIDE_STREET_AREAS,
        SPEEDWAY_GATE,
        SPEEDWAY_NORTH_GATE,
        SPEEDWAY,
        ...STAND_WALKS,
        POST_OFFICE_YARD,
        POST_OFFICE_BAY,
        RANGE_FLOOR,
        RANGE_GATE,
        PAINT_FIELD,
        PAINT_DECK,
        PAINT_ENTRY,
        PAINT_GATE,
        PARK,
        PARK_GATE,
        AIRFIELD,
        AIRFIELD_WAY,
        BEACH,
        PIER,
        PIER_HEAD,
        ...FREIGHT_AISLES,
        ...FREIGHT_GATES,
        CHIP_DOWNS,
        DOWNS_PATH,
        ...SHOP_INTERIORS.flatMap((s) => [s.room, s.door]),
      ],
    },
    {
      level: 1,
      name: 'Games Floor',
      y: STOREY_HEIGHT,
      holes: [
        { minX: STAIRS.minX, maxX: STAIRS.maxX, minZ: STAIRS.minZ, maxZ: STAIRS.maxZ },
        ATRIUM,
      ],
      regions: [BALCONY, ...balconyDoorways(BUILDING, BALCONY)],
      balcony: BALCONY,
    },
  ],
  stairs: [STAIRS],
  frontDoor: FRONT_DOOR,
  wings: [HIGH_ROLLER, FOOD_COURT],
};

/** Everywhere walkable on a floor: the bounds, then the floor's own regions. */
/** Up on the rooftops, out in the town (see roofs.ts): a floor of its own. */
export const ROOF_LEVEL = 9;

export function regionsOn(area: AreaLayout, level = 0): Rect[] {
  const floor = area.floors.find((f) => f.level === level);
  return [area.bounds, ...(floor?.regions ?? []), ...(floor?.town ?? [])];
}

/** A floor's ground without the town: where NPC patrons go, and where the sun casts shadows. */
export function venueRegionsOn(area: AreaLayout, level = 0): Rect[] {
  const floor = area.floors.find((f) => f.level === level);
  return [area.bounds, ...(floor?.regions ?? [])];
}

const inRectWithin = (r: Rect, x: number, z: number, pad: number) =>
  x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad;

/** True if a point is inside the building or one of its wings (walls included), not out on the street. */
export function isIndoors(area: AreaLayout, x: number, z: number): boolean {
  return [area.bounds, ...(area.wings ?? []).map((w) => w.bounds)].some((r) =>
    inRectWithin(r, x, z, WALL_GAP),
  );
}

/**
 * Which room a point is in: a wing's id, 'main' for the main room,
 * 'balcony' on an upper floor's balcony, or null (outside, or in a doorway
 * between rooms).
 */
export function roomOf(area: AreaLayout, x: number, z: number, level = 0): string | null {
  const balcony = area.floors.find((f) => f.level === level)?.balcony;
  if (balcony && inRectWithin(balcony, x, z, 0)) return 'balcony';
  const wing = area.wings?.find((w) => inRectWithin(w.bounds, x, z, 0));
  if (wing) return wing.id;
  return inRectWithin(area.bounds, x, z, 0) ? 'main' : null;
}

/** The smallest rectangle holding a floor's walkable ground (the town left out unless asked for). */
export function extentOfLevel(area: AreaLayout, level = 0, withTown = false): Rect {
  const all = withTown ? regionsOn(area, level) : venueRegionsOn(area, level);
  return {
    minX: Math.min(...all.map((r) => r.minX)),
    maxX: Math.max(...all.map((r) => r.maxX)),
    minZ: Math.min(...all.map((r) => r.minZ)),
    maxZ: Math.max(...all.map((r) => r.maxZ)),
  };
}

/** Clamp a point into a rectangle. */
export function clampToRect(r: Rect, x: number, z: number): { x: number; z: number } {
  return { x: Math.min(r.maxX, Math.max(r.minX, x)), z: Math.min(r.maxZ, Math.max(r.minZ, z)) };
}

/**
 * The nearest point on a floor's walkable ground (the bounds or one of the
 * floor's regions), ignoring obstacles: walking into a wall stops flush
 * against it instead of passing through.
 */
export function clampToBounds(
  area: AreaLayout,
  x: number,
  z: number,
  level = 0,
): { x: number; z: number } {
  if (level === ROOF_LEVEL) return { x, z }; // (the roofs have their own edges)
  let best = clampToRect(area.bounds, x, z);
  let bestDistance = Math.hypot(best.x - x, best.z - z);
  for (const r of regionsOn(area, level).slice(1)) {
    const p = clampToRect(r, x, z);
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bestDistance) [best, bestDistance] = [p, d];
  }
  return best;
}
