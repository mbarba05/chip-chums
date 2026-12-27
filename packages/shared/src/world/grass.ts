/**
 * The grass beside the streets: open ground you can walk over and drive on, from the sidewalk
 * back past the houses, except where something stands on it.
 *
 * It's worked out from the streets and what's built along them rather than listed, so a new
 * house or street needs nothing doing here.
 */
import { CHIP_DOWNS } from './downs';
import {
  AIRFIELD,
  BEACH,
  FREIGHT_YARD,
  HANGAR,
  HOUSES,
  HOUSE_DEPTH,
  LAKE,
  MAIN_EAST,
  MAIN_WEST,
  PAINTBALL_LOT,
  PARK,
  POST_OFFICE,
  POST_OFFICE_BAY,
  POST_OFFICE_YARD,
  RANGE_LOT,
  SHOP_DEPTH,
  SIDE_STREETS,
  SLICK,
  STOREFRONT_Z,
  STREET,
  TOWERS,
  TOWN_EDGE,
  VERGE_TREES,
  WAREHOUSES,
  streetArea,
  type Rect,
} from './layout';
import { SKYLINE } from './roofs';
import { SPEEDWAY } from './speedway';

/** The grass goes this far back from a sidewalk (m): round behind the houses, and a bit. */
export const GRASS_DEPTH = 17;
/** How fast a car can go on it, as a share of its top speed. */
export const GRASS_PACE = 0.8;

const grown = (r: Rect, by: number): Rect => ({
  minX: r.minX - by,
  maxX: r.maxX + by,
  minZ: r.minZ - by,
  maxZ: r.maxZ + by,
});

/** The streets with the grass along both sides of each (so you can cross the edge anywhere). */
const STRIPS: Rect[] = [
  {
    minX: MAIN_WEST,
    maxX: MAIN_EAST,
    minZ: STREET.minZ - GRASS_DEPTH,
    maxZ: STREET.maxZ + GRASS_DEPTH,
  },
  ...SIDE_STREETS.map((street) => {
    const r = streetArea(street);
    return street.along === 'z'
      ? { ...r, minX: r.minX - GRASS_DEPTH, maxX: r.maxX + GRASS_DEPTH }
      : { ...r, minZ: r.minZ - GRASS_DEPTH, maxZ: r.maxZ + GRASS_DEPTH };
  }),
];

/** A porch, its step and the mailbox stand this far out from a house's front (m). */
const PORCH = 1.7;

/** Where there's no driving on the grass: buildings, trees, and places with ways in of their own. */
const TAKEN: Rect[] = [
  ...SKYLINE.map((b) => grown(b, b.slope?.over ?? 0.3)),
  // (Loading docks, awnings and planters stick out of these.)
  ...[...WAREHOUSES, ...TOWERS, HANGAR].map((b) => grown(b, 1.6)),
  ...HOUSES.map((h) => {
    const out = HOUSE_DEPTH / 2 + PORCH / 2;
    const x = h.x + Math.sin(h.rotY) * out;
    const z = h.z + Math.cos(h.rotY) * out;
    // As wide as the porch and the mailbox: the rest of the yard's open right up to the wall.
    const [w, d] = Math.abs(Math.sin(h.rotY)) > 0.5 ? [PORCH / 2, 2.4] : [2.4, PORCH / 2];
    return { minX: x - w, maxX: x + w, minZ: z - d, maxZ: z + d };
  }),
  // Cars left with their noses out of the garage.
  ...HOUSES.filter((h) => h.parked === 'garage').map((h) => {
    const { x, z } = h.garage.door;
    return grown({ minX: x, maxX: x, minZ: z, maxZ: z }, 2);
  }),
  // The fences across the ends of streets that go nowhere.
  ...SIDE_STREETS.flatMap((street) => {
    const r = streetArea(street);
    const fence = (at: number): Rect =>
      street.along === 'z' ? { ...r, minZ: at, maxZ: at } : { ...r, minX: at, maxX: at };
    return [
      ...(street.joins.from ? [] : [grown(fence(street.from - 0.3), 0.4)]),
      ...(street.joins.to || street.openEnd ? [] : [grown(fence(street.to + 0.3), 0.4)]),
    ];
  }),
  // The middle of town: the casino, its gardens and the shops on one side, the row on the other.
  { minX: -TOWN_EDGE, maxX: TOWN_EDGE, minZ: -60, maxZ: STREET.minZ },
  { minX: -TOWN_EDGE, maxX: TOWN_EDGE, minZ: STREET.maxZ, maxZ: STOREFRONT_Z + SHOP_DEPTH + 1 },
  grown(CHIP_DOWNS, 2),
  grown(PARK, 2),
  grown(PAINTBALL_LOT, 1),
  grown(RANGE_LOT, 1),
  // Slick's corner, round by the range.
  grown({ minX: SLICK.x, maxX: SLICK.x, minZ: SLICK.z, maxZ: SLICK.z }, 4),
  grown(FREIGHT_YARD, 1.5),
  // (The backs of its stands are along the west side.)
  { ...grown(SPEEDWAY, 1.5), minX: SPEEDWAY.minX - 8 },
  grown(AIRFIELD, 1),
  { ...BEACH, minX: BEACH.minX - 60 },
  grown(POST_OFFICE, 1),
  grown(POST_OFFICE_YARD, 0.5),
  grown(POST_OFFICE_BAY, 0.8),
  grown({ minX: LAKE.x, maxX: LAKE.x, minZ: LAKE.z, maxZ: LAKE.z }, LAKE.r + 4),
  ...VERGE_TREES.map((t) => grown({ minX: t.x, maxX: t.x, minZ: t.z, maxZ: t.z }, 0.4)),
];

const SQUARE = 16;
interface Square {
  strips: Rect[];
  taken: Rect[];
}
let squares: Map<number, Square> | null = null;
const key = (i: number, j: number) => (i + 500) * 1000 + j + 500;
/** What's by here: it's asked for every car, every step. */
function near(x: number, z: number): Square | undefined {
  if (!squares) {
    const made = (squares = new Map<number, Square>());
    const put = (r: Rect, which: keyof Square, by: number) => {
      for (let i = Math.floor((r.minX - by) / SQUARE); i <= Math.floor((r.maxX + by) / SQUARE); i++)
        for (
          let j = Math.floor((r.minZ - by) / SQUARE);
          j <= Math.floor((r.maxZ + by) / SQUARE);
          j++
        ) {
          let s = made.get(key(i, j));
          if (!s) made.set(key(i, j), (s = { strips: [], taken: [] }));
          s[which].push(r);
        }
    };
    for (const r of STRIPS) put(r, 'strips', 0);
    // (By as much as the widest thing anyone asks about.)
    for (const r of TAKEN) put(r, 'taken', 2);
  }
  return squares.get(key(Math.floor(x / SQUARE), Math.floor(z / SQUARE)));
}

/** Whether something this wide (its radius, m; 2 at most) has open grass, or street, all under it. */
export function onGrass(x: number, z: number, r = 0): boolean {
  const s = near(x, z);
  return (
    !!s &&
    s.strips.some(
      (a) => x >= a.minX + r && x <= a.maxX - r && z >= a.minZ + r && z <= a.maxZ - r,
    ) &&
    s.taken.every((b) => x <= b.minX - r || x >= b.maxX + r || z <= b.minZ - r || z >= b.maxZ + r)
  );
}
