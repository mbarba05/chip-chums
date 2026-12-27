/**
 * Your own house: any house in town can be bought at its front door. Behind the door is a home
 * of your own (a room you furnish, and a garage your cars stand in), somewhere far off the map:
 * each player's in a lobby has its own spot there, so two players can own the same house and
 * each still has theirs, and friends can come in and see it.
 *
 * Everything here is shared: the server checks purchases and layouts by the same rules the
 * client offers them by, and walking round the furniture is the usual movement code.
 */
import type { Avatar } from '../protocol/messages';
import { CAR_MODELS, hitsObstacle, onRoad, type CarModelId, type OwnedCar } from './cars';
import {
  CASINO_FLOOR,
  HOUSES,
  LANE_ROAD,
  SIDE_STREETS,
  type AreaLayout,
  type House,
  type LoungeSeat,
  type Rect,
  type Solid,
} from './layout';
import { isWalkable } from './movement';

// ------------------------------------------------------------------ buying one

/** What a house costs, by its street: the closer to the casino, the dearer. */
const STREET_PRICES: Record<string, number> = {
  maple: 5000,
  oak: 4000,
  birch: 3500,
  cedar: 3200,
  willow: 3000,
  pine: 2800,
  elm: 2800,
  ash: 2500,
};
export const housePrice = (house: House): number => {
  const key = Object.keys(STREET_PRICES).find((k) => house.street.startsWith(k));
  return key ? STREET_PRICES[key]! : 3000;
};
/** What you get back for the house you had when you buy another. */
export const tradeIn = (house: House): number => Math.floor(housePrice(house) / 2);
export const houseById = (id: string): House | undefined => HOUSES.find((h) => h.id === id);

/** How close to a front door (or garage) you can use it from. */
export const HOME_REACH = 2.4;
/** Where you stand to use a house's front door, and its garage door: a step out toward the street. */
export function doorstep(house: House, by: HomeDoor): { x: number; z: number } {
  const at = by === 'garage' ? house.garage.door : house.door;
  const out = by === 'garage' ? 1.4 : 1.2;
  return { x: at.x + Math.sin(house.rotY) * out, z: at.z + Math.cos(house.rotY) * out };
}
export type HomeDoor = 'door' | 'garage';

/**
 * Where you come out of a house: the nearest open ground in front of that door. (The doorstep
 * itself is no good: it's up against the porch, where you couldn't take a step.) `clear` says
 * whether anything else, like a parked car, is in the way of a spot.
 */
export function wayOut(
  house: House,
  by: HomeDoor,
  clear: (at: { x: number; z: number }) => boolean = () => true,
): { x: number; z: number } {
  const at = by === 'garage' ? house.garage.door : house.door;
  const [fx, fz] = [Math.sin(house.rotY), Math.cos(house.rotY)];
  let open: { x: number; z: number } | null = null;
  for (let out = 1; out <= 6; out += 0.25)
    for (const side of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
      const p = { x: at.x + fx * out + fz * side, z: at.z + fz * out - fx * side };
      // Open here, and on toward the street (not a gap behind a pair of posts).
      const ahead = [0, 0.5, 1, 1.5, 2];
      if (!ahead.every((d) => isWalkable(CASINO_FLOOR, p.x + fx * d, p.z + fz * d))) continue;
      if (clear(p)) return p;
      open ??= p;
    }
  return open ?? house.gate;
}

/** How close to its garage you can put your car away from (driving). */
export const GARAGE_REACH = 10;

/** Where a car taken out of a house's garage can stand: along the curb out front, nearest first. */
export function curbSpots(
  house: House,
  model: CarModelId,
): Array<{ x: number; z: number; rotY: number }> {
  const street = SIDE_STREETS.find((s) => s.id === house.street);
  if (!street) return [];
  const alongZ = street.along === 'z';
  const side = Math.sign(alongZ ? house.x - street.at : house.z - street.at) || 1;
  const across = street.at + side * (LANE_ROAD / 2 - 1.6);
  const from = alongZ ? house.garage.door.z : house.garage.door.x;
  // Facing the way the traffic goes on that side (keep right).
  const rotY = alongZ ? (side > 0 ? Math.PI : 0) : side > 0 ? Math.PI / 2 : -Math.PI / 2;
  return [0, 5.5, -5.5, 11, -11, 16.5, -16.5, 22, -22]
    .map((d) => (alongZ ? { x: across, z: from + d, rotY } : { x: from + d, z: across, rotY }))
    .filter((p) => {
      const { length } = CAR_MODELS[model];
      return onRoad(p, length) && !hitsObstacle(p, length);
    });
}

// ------------------------------------------------------------------ furniture

export interface FurnitureDef {
  name: string;
  icon: string;
  price: number;
  /** Its footprint, facing +z: along x and along z. */
  w: number;
  d: number;
  /** A rug: other things stand on it, and you walk over it. */
  flat?: true;
  /** Where critters sit on it, and how high. */
  seats?: Array<{ x: number; z: number; height: number }>;
  /** What you can do at it. */
  use?: HomeUse;
  /** It can't be bought: you get one for each you've won (a Chip Cup, a ring toss plush). */
  won?: 'cupsWon' | 'plushWon';
}
/** What furniture can do. Guests can use some of it too (see GUEST_USES). */
export type HomeUse = 'sleep' | 'dress' | 'tv' | 'arcade' | 'trophies' | 'fish' | 'snack' | 'cook';
export const GUEST_USES: readonly HomeUse[] = ['tv', 'arcade', 'fish', 'snack', 'cook'];

export const FURNITURE = {
  bed: { name: 'Cozy bed', icon: '🛏️', price: 150, w: 1.6, d: 2.4, use: 'sleep' },
  bigbed: { name: 'Royal bed', icon: '👑', price: 600, w: 2.4, d: 2.5, use: 'sleep' },
  wardrobe: { name: 'Wardrobe', icon: '👕', price: 200, w: 1.6, d: 0.75, use: 'dress' },
  couch: {
    name: 'Couch',
    icon: '🛋️',
    price: 250,
    w: 2.6,
    d: 1.1,
    seats: [
      { x: -0.55, z: 0.1, height: 0.5 },
      { x: 0.55, z: 0.1, height: 0.5 },
    ],
  },
  armchair: {
    name: 'Armchair',
    icon: '💺',
    price: 140,
    w: 1.3,
    d: 1.1,
    seats: [{ x: 0, z: 0.1, height: 0.5 }],
  },
  chair: {
    name: 'Chair',
    icon: '🪑',
    price: 40,
    w: 0.75,
    d: 0.75,
    seats: [{ x: 0, z: 0.05, height: 0.6 }],
  },
  coffee: { name: 'Coffee table', icon: '☕', price: 80, w: 1.4, d: 0.8 },
  table: { name: 'Dining table', icon: '🍽️', price: 160, w: 2, d: 1.1 },
  kitchen: { name: 'Kitchen', icon: '🍳', price: 450, w: 2.6, d: 0.8, use: 'cook' },
  fridge: { name: 'Fridge', icon: '🧊', price: 300, w: 1, d: 0.85, use: 'snack' },
  tv: { name: 'Big TV', icon: '📺', price: 350, w: 2, d: 0.55, use: 'tv' },
  bookshelf: { name: 'Bookshelf', icon: '📚', price: 130, w: 1.5, d: 0.5 },
  lamp: { name: 'Floor lamp', icon: '💡', price: 60, w: 0.6, d: 0.6 },
  plant: { name: 'Potted plant', icon: '🪴', price: 45, w: 0.7, d: 0.7 },
  aquarium: { name: 'Fish tank', icon: '🐠', price: 500, w: 1.6, d: 0.65, use: 'fish' },
  arcade: { name: 'Arcade cabinet', icon: '🕹️', price: 900, w: 0.95, d: 1, use: 'arcade' },
  trophies: { name: 'Trophy case', icon: '🏆', price: 1200, w: 1.3, d: 0.55, use: 'trophies' },
  chipcup: { name: 'Chip Cup', icon: '🏁', price: 0, w: 0.8, d: 0.8, won: 'cupsWon' },
  plush: { name: 'Giant plush', icon: '🧸', price: 0, w: 1, d: 0.9, won: 'plushWon' },
  rug: { name: 'Round rug', icon: '🟣', price: 60, w: 2.8, d: 2.8, flat: true },
  longrug: { name: 'Long rug', icon: '🟥', price: 90, w: 3.4, d: 2.2, flat: true },
} as const satisfies Record<string, FurnitureDef>;
export type FurnitureId = keyof typeof FURNITURE;
export const FURNITURE_IDS = Object.keys(FURNITURE) as [FurnitureId, ...FurnitureId[]];
export const furniture = (id: FurnitureId): FurnitureDef => FURNITURE[id];
/** What selling a piece gives back. */
export const resale = (id: FurnitureId): number => Math.floor(FURNITURE[id].price / 2);
/** The most of one thing you can own, and the most things standing in the room. */
export const MAX_OF_ONE = 12;
export const MAX_PLACED = 60;

/** Something standing in the room: where (in the room), and its quarter turns. */
export interface PlacedItem {
  item: FurnitureId;
  x: number;
  z: number;
  turn: number;
}

export const HOME_WALLS = [
  '#f3e3c8',
  '#cfe3d4',
  '#c9d9ee',
  '#f2cbd3',
  '#6d5a8c',
  '#b8654a',
] as const;
export const HOME_FLOORS = ['oak', 'walnut', 'tile', 'carpet-red', 'carpet-blue'] as const;
export type HomeWall = (typeof HOME_WALLS)[number];
export type HomeFloor = (typeof HOME_FLOORS)[number];
/** New wallpaper or a new floor. */
export const REDECORATE_PRICE = 75;

// ------------------------------------------------------------------ outfits

/** The parts of a look that are clothes (a wardrobe keeps these; hair and fur stay on you). */
export const OUTFIT_FIELDS = [
  'outfit',
  'top',
  'fit',
  'hat',
  'hatColor',
  'eyewear',
  'eyewearColor',
] as const;
export type Outfit = Pick<Avatar, 'outfit'> &
  Partial<Pick<Avatar, Exclude<(typeof OUTFIT_FIELDS)[number], 'outfit'>>>;
export const OUTFIT_SLOTS = 6;

const pickFields = (look: Outfit): Outfit =>
  Object.fromEntries(
    OUTFIT_FIELDS.filter((f) => look[f] !== undefined).map((f) => [f, look[f]]),
  ) as unknown as Outfit;
/** The clothes someone has on. */
export const outfitOf = (look: Avatar): Outfit => pickFields(look);
/** Someone changed into an outfit: only the clothes change. */
export function dressedIn(look: Avatar, outfit: Outfit): Avatar {
  const body = Object.fromEntries(
    Object.entries(look).filter(([k]) => !(OUTFIT_FIELDS as readonly string[]).includes(k)),
  );
  return { ...body, ...pickFields(outfit) } as Avatar;
}

// ------------------------------------------------------------------ what's saved

/** A player's home, saved to their account. */
export interface Home {
  houseId: string;
  wall: HomeWall;
  floor: HomeFloor;
  /** How many of each thing they own (standing in the room or put away). */
  owned: Partial<Record<FurnitureId, number>>;
  items: PlacedItem[];
  outfits: Array<Outfit | null>;
  /** Friends can't come in. */
  locked: boolean;
  /** Laid out for the bigger rooms (homes from before them are spread out once: see roomier). */
  size?: 2;
}

/** A new home: a bed, a wardrobe and a few things to start with. */
export function newHome(houseId: string): Home {
  return {
    houseId,
    wall: HOME_WALLS[0],
    floor: HOME_FLOORS[0],
    owned: { bed: 1, wardrobe: 1, lamp: 1, rug: 1, chair: 1 },
    items: [
      { item: 'bed', x: -7.5, z: -5.25, turn: 0 },
      { item: 'wardrobe', x: -5, z: -6, turn: 0 },
      { item: 'lamp', x: -6.25, z: -6, turn: 0 },
      { item: 'rug', x: 0, z: 0, turn: 0 },
      { item: 'chair', x: 5.5, z: -5.5, turn: 0 },
    ],
    outfits: Array.from({ length: OUTFIT_SLOTS }, () => null),
    locked: false,
    size: 2,
  };
}

/**
 * A home from when the living room was smaller: what stood out toward a wall moves out with it.
 * Things only ever move apart, so nothing ends up on top of anything else.
 */
export function roomier(home: Home): Home {
  if (home.size === 2) return home;
  const out = (v: number, by: number) => (Math.abs(v) > 2 ? v + Math.sign(v) * by : v);
  const items = home.items.map((p) => ({ ...p, x: out(p.x, 2.25), z: out(p.z, 1.75) }));
  return { ...home, items, size: 2 };
}

/** What everyone inside a home sees of it. */
export interface HomeView {
  ownerId: string;
  ownerName: string;
  /** Which of the lobby's homes it is (where it stands: see homeOrigin). */
  slot: number;
  houseId: string;
  wall: HomeWall;
  floor: HomeFloor;
  items: PlacedItem[];
  /** The channel the TV's on (TV_OFF: it's off). */
  tv: number;
  /** The cars standing in the garage (not the one that's out). */
  cars: OwnedCar[];
}

/** A TV that's off; the channel one starts on; and a cap on channel numbers. */
export const TV_OFF = -1;
export const TV_START = 1;
export const MAX_CHANNEL = 20;

/** A home in this lobby, as everyone hears of it. */
export interface HomeListing {
  ownerId: string;
  ownerName: string;
  houseId: string;
  locked: boolean;
}

// ------------------------------------------------------------------ the rooms

/** Homes stand in a row, well off the map. */
const HOMES_X = 1000;
const HOMES_APART = 60;
/** Anything past here is in a home, not in town. */
export const HOMES_FROM = HOMES_X - 30;
export const homeOrigin = (slot: number) => ({ x: HOMES_X + slot * HOMES_APART, z: 0 });

/** The walkable rooms, round the living room's middle; walls stand HOME_WALL_GAP further out. */
export const HOME_ROOM: Rect = { minX: -8, maxX: 8, minZ: -6, maxZ: 6 };
export const HOME_GARAGE: Rect = { minX: 11.8, maxX: 31, minZ: -4.1, maxZ: 4.1 };
export const HOME_PASSAGE: Rect = { minX: 7.8, maxX: 12, minZ: -0.8, maxZ: 0.8 };
export const HOME_WALL_GAP = 0.5;
export const HOME_CEILING = 4.3;
/** Inside: the front door and the garage door, in the walls toward +z. */
export const HOME_DOOR = { x: 0, z: HOME_ROOM.maxZ };
export const HOME_GARAGE_DOOR = { x: HOME_GARAGE.minX + 9.6, z: HOME_GARAGE.maxZ };
/** Where cars stand in the garage, nose to the door. */
export const HOME_BAYS = Array.from({ length: 6 }, (_, i) => ({
  x: HOME_GARAGE.minX + 1.6 + i * 3.2,
  z: -1.6,
}));
/** The garage's workbench, by the door: where you sell your cars. */
export const HOME_BENCH = { x: HOME_GARAGE.minX + 2, z: HOME_GARAGE.maxZ };
/** How close to a car in the garage you can get in from. */
export const BAY_REACH = 3.4;

/** Floor that has to stay clear: inside the front door, and the way through to the garage. */
const KEEP_CLEAR: Rect[] = [
  { minX: -1, maxX: 1, minZ: HOME_ROOM.maxZ - 1.3, maxZ: HOME_ROOM.maxZ + 0.9 },
  { minX: HOME_ROOM.maxX - 1.1, maxX: HOME_ROOM.maxX + 0.9, minZ: -1, maxZ: 1 },
];
/** Furniture can stand right up to the walls. */
const PLACE_ROOM: Rect = {
  minX: HOME_ROOM.minX - HOME_WALL_GAP,
  maxX: HOME_ROOM.maxX + HOME_WALL_GAP,
  minZ: HOME_ROOM.minZ - HOME_WALL_GAP,
  maxZ: HOME_ROOM.maxZ + HOME_WALL_GAP,
};
/** Things are placed to the nearest quarter meter. */
export const PLACE_STEP = 0.25;

/** The floor a placed thing covers. */
export function footprint(p: PlacedItem): Rect {
  const { w, d } = furniture(p.item);
  const [hw, hd] = p.turn % 2 ? [d / 2, w / 2] : [w / 2, d / 2];
  return { minX: p.x - hw, maxX: p.x + hw, minZ: p.z - hd, maxZ: p.z + hd };
}
const overlap = (a: Rect, b: Rect) =>
  a.minX < b.maxX - 0.01 &&
  a.maxX > b.minX + 0.01 &&
  a.minZ < b.maxZ - 0.01 &&
  a.maxZ > b.minZ + 0.01;

/** Why something can't stand here among the others (null: it can). */
export function cantPlace(p: PlacedItem, others: readonly PlacedItem[]): string | null {
  const r = footprint(p);
  if (
    r.minX < PLACE_ROOM.minX - 0.01 ||
    r.maxX > PLACE_ROOM.maxX + 0.01 ||
    r.minZ < PLACE_ROOM.minZ - 0.01 ||
    r.maxZ > PLACE_ROOM.maxZ + 0.01
  )
    return 'Too close to the wall';
  if (furniture(p.item).flat) return null;
  if (KEEP_CLEAR.some((k) => overlap(k, r))) return 'Keep the doorways clear';
  if (others.some((o) => !furniture(o.item).flat && overlap(footprint(o), r)))
    return 'Something’s in the way';
  return null;
}

/** Pull a thing in from the walls until it fits in the room, on the grid. */
export function snapToRoom(p: PlacedItem): PlacedItem {
  const r = footprint(p);
  const fit = (v: number, lo: number, hi: number, half: number) => {
    const least = Math.ceil((lo + half - 0.01) / PLACE_STEP) * PLACE_STEP;
    const most = Math.floor((hi - half + 0.01) / PLACE_STEP) * PLACE_STEP;
    return Math.min(most, Math.max(least, Math.round(v / PLACE_STEP) * PLACE_STEP));
  };
  return {
    ...p,
    x: fit(p.x, PLACE_ROOM.minX, PLACE_ROOM.maxX, (r.maxX - r.minX) / 2),
    z: fit(p.z, PLACE_ROOM.minZ, PLACE_ROOM.maxZ, (r.maxZ - r.minZ) / 2),
  };
}

/** What's wrong with a whole layout, if anything: more than they own, or something that can't stand there. */
export function layoutProblem(items: readonly PlacedItem[], owned: Home['owned']): string | null {
  if (items.length > MAX_PLACED) return `That’s plenty: ${MAX_PLACED} things at most`;
  const count = new Map<FurnitureId, number>();
  for (const [i, p] of items.entries()) {
    const n = (count.get(p.item) ?? 0) + 1;
    count.set(p.item, n);
    if (n > (owned[p.item] ?? 0)) return `You don’t have that many: ${furniture(p.item).name}`;
    const no = cantPlace(p, items.slice(0, i));
    if (no) return no;
  }
  return null;
}

/** How many of something are put away (owned but not standing in the room). */
export const putAway = (home: Pick<Home, 'owned' | 'items'>, item: FurnitureId): number =>
  (home.owned[item] ?? 0) - home.items.filter((p) => p.item === item).length;

/** A point on a placed thing (its own coordinates, facing +z) in the room. */
function onItem(p: PlacedItem, x: number, z: number): { x: number; z: number } {
  const a = (p.turn * Math.PI) / 2;
  return {
    x: p.x + x * Math.cos(a) + z * Math.sin(a),
    z: p.z - x * Math.sin(a) + z * Math.cos(a),
  };
}

/** The home as somewhere to walk about in: its rooms, with the furniture and cars in the way. */
export function homeArea(view: Pick<HomeView, 'slot' | 'items' | 'cars'>): AreaLayout {
  const o = homeOrigin(view.slot);
  const at = (r: Rect): Rect => ({
    minX: r.minX + o.x,
    maxX: r.maxX + o.x,
    minZ: r.minZ + o.z,
    maxZ: r.maxZ + o.z,
  });
  const solids: Solid[] = view.items
    .filter((p) => !furniture(p.item).flat)
    .map((p) => at(footprint(p)));
  view.cars.forEach((c, i) => {
    const bay = HOME_BAYS[i];
    if (!bay) return;
    const half = CAR_MODELS[c.model].length / 2;
    solids.push(
      at({ minX: bay.x - 0.95, maxX: bay.x + 0.95, minZ: bay.z - half, maxZ: bay.z + half }),
    );
  });
  const seats: LoungeSeat[] = view.items.flatMap((p, i) =>
    (furniture(p.item).seats ?? []).map((s, n) => {
      const spot = onItem(p, s.x, s.z);
      return {
        id: `home-${view.slot}-${i}-${n}`,
        kind: s.height > 0.55 ? ('chair' as const) : ('couch' as const),
        x: spot.x + o.x,
        z: spot.z + o.z,
        rotY: (p.turn * Math.PI) / 2,
        height: s.height,
      };
    }),
  );
  return {
    id: `home-${view.slot}`,
    name: 'Home',
    bounds: at(HOME_ROOM),
    spawn: { ...homeSpawn(view.slot, 'door') },
    tables: [],
    stations: [],
    obstacles: [],
    solids,
    seats,
    tvs: [],
    watchSpots: [],
    floors: [
      { level: 0, name: 'Home', y: 0, holes: [], regions: [at(HOME_PASSAGE), at(HOME_GARAGE)] },
    ],
    stairs: [],
  };
}

/** Where you turn up inside, having come in by one of the doors. */
export function homeSpawn(slot: number, by: HomeDoor): { x: number; z: number; rotY: number } {
  const o = homeOrigin(slot);
  const d = by === 'garage' ? HOME_GARAGE_DOOR : HOME_DOOR;
  return { x: o.x + d.x, z: o.z + d.z - 1.2, rotY: Math.PI };
}

/** Something in the room that does something (a bed, a TV): where, in the world. */
export function homeUses(
  view: Pick<HomeView, 'slot' | 'items'>,
): Array<{ use: HomeUse; x: number; z: number }> {
  const o = homeOrigin(view.slot);
  return view.items.flatMap((p) => {
    const { use } = furniture(p.item);
    return use ? [{ use, x: p.x + o.x, z: p.z + o.z }] : [];
  });
}
/** How close to a bed, a TV and so on (its middle) you use it from. */
export const USE_REACH = 2.5;
/** How long a sleep takes (ms). */
export const SLEEP_MS = 3500;
