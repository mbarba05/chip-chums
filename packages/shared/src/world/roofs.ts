/**
 * The tops of buildings: how high and what shape each one's roof is, for landing on (see
 * aircraft.ts) and for walking about on.
 *
 * Someone up on a roof is on ROOF_LEVEL, a floor that's everywhere over the town: how high
 * they stand follows from which roof they're over, the way it does on the ground.
 */
import { DOWNS_BARN } from './downs';
import {
  CASINO_FLOOR,
  CONTROL_TOWER,
  DEALERSHIP,
  FOOD_COURT,
  HANGAR,
  HIGH_ROLLER,
  HOUSES,
  HOUSE_DEPTH,
  HOUSE_WIDTH,
  LIGHTHOUSE,
  MOD_SHOP,
  POST_OFFICE,
  SHOP_DEPTH,
  STOREFRONTS,
  STOREFRONT_WIDTH,
  STOREFRONT_Z,
  TOWERS,
  CONTAINER,
  CONTAINERS,
  WAREHOUSES,
  storefrontAt,
  type Circle,
  type Rect,
} from './layout';

interface Spot {
  x: number;
  z: number;
}

/** Something solid, and its roof. */
export interface Block extends Rect {
  /** The highest it gets. */
  top: number;
  /**
   * A roof that isn't flat: it falls away to `eaves` on both sides of a ridge down its middle,
   * straight ('gable') or rounded ('barrel'). `across`: the way it falls. `over`: how far it
   * hangs out past the walls.
   */
  slope?: { shape: 'gable' | 'barrel'; across: 'x' | 'z'; eaves: number; over: number };
  /** Too pointed to stand on. */
  steep?: true;
}

const round = (c: { x: number; z: number; r: number }, top: number): Block => ({
  minX: c.x - c.r,
  maxX: c.x + c.r,
  minZ: c.z - c.r,
  maxZ: c.z + c.r,
  top,
  steep: true,
});
/** Out to a building's walls, from its rooms. */
const walls = (r: Rect, top: number): Block => ({
  minX: r.minX - 1,
  maxX: r.maxX + 1,
  minZ: r.minZ - 1,
  maxZ: r.maxZ + 1,
  top,
});

/** The casino's roof, over both its floors, and its wings'. */
export const CASINO_TOP = 15.8;
export const WING_TOP = 9.8;
/** How tall each shop on Main Street is, walls first; its roof is a slab on top. */
export const shopHeight = (i: number): number => 7 + ((i * 37) % 5);
const SHOP_SLAB = 0.5;
/** A house's walls, and how far its roof rises above them and hangs out past them. */
export const HOUSE_WALLS = 4.6;
export const HOUSE_RISE = 2.8;
export const HOUSE_EAVES = 0.6;

/** Every building in town. */
export const SKYLINE: Block[] = [
  walls(CASINO_FLOOR.bounds, CASINO_TOP),
  walls(HIGH_ROLLER.bounds, WING_TOP),
  walls(FOOD_COURT.bounds, WING_TOP),
  ...STOREFRONTS.map((_, i) => {
    const { x } = storefrontAt(i);
    return {
      minX: x - STOREFRONT_WIDTH / 2,
      maxX: x + STOREFRONT_WIDTH / 2,
      minZ: STOREFRONT_Z,
      maxZ: STOREFRONT_Z + SHOP_DEPTH,
      top: shopHeight(i) + SHOP_SLAB,
    };
  }),
  {
    minX: DEALERSHIP.x - DEALERSHIP.width / 2,
    maxX: DEALERSHIP.x + DEALERSHIP.width / 2,
    minZ: DEALERSHIP.minZ,
    maxZ: DEALERSHIP.maxZ,
    top: 6.8,
  },
  { ...MOD_SHOP, top: 6.5 },
  { ...POST_OFFICE, top: 6.6 },
  // The racecourse: its barn, and the grandstand's roof.
  {
    minX: DOWNS_BARN.minX,
    maxX: DOWNS_BARN.maxX,
    minZ: DOWNS_BARN.minZ,
    maxZ: DOWNS_BARN.maxZ,
    top: 6.25,
    slope: { shape: 'gable', across: 'x', eaves: 4.4, over: 0.3 },
  },
  { minX: -23, maxX: 13, minZ: -31, maxZ: -23, top: 7.4 },
  ...HOUSES.map((h): Block => {
    const facesX = Math.abs(Math.sin(h.rotY)) > 0.5;
    const [w, d] = facesX ? [HOUSE_DEPTH, HOUSE_WIDTH] : [HOUSE_WIDTH, HOUSE_DEPTH];
    return {
      minX: h.x - w / 2,
      maxX: h.x + w / 2,
      minZ: h.z - d / 2,
      maxZ: h.z + d / 2,
      top: HOUSE_WALLS + HOUSE_RISE,
      slope: {
        shape: 'gable',
        across: facesX ? 'x' : 'z',
        eaves: HOUSE_WALLS,
        over: HOUSE_EAVES,
      },
    };
  }),
  ...TOWERS.map(({ height, minX, maxX, minZ, maxZ }) => ({ minX, maxX, minZ, maxZ, top: height })),
  ...WAREHOUSES.map(({ height, minX, maxX, minZ, maxZ }) => ({
    minX,
    maxX,
    minZ,
    maxZ,
    top: height,
  })),
  ...CONTAINERS.map(({ x, z, high }) => ({
    minX: x - CONTAINER.long / 2,
    maxX: x + CONTAINER.long / 2,
    minZ: z - CONTAINER.wide / 2,
    maxZ: z + CONTAINER.wide / 2,
    top: high * CONTAINER.high,
  })),
  { ...HANGAR, top: 9.32, slope: { shape: 'barrel', across: 'x', eaves: 5, over: 0 } },
  round(CONTROL_TOWER, CONTROL_TOWER.height),
  round(LIGHTHOUSE, LIGHTHOUSE.height),
];

/** The stair hut and air conditioner on each of downtown's towers, in the corners round the H. */
export const TOWER_HUT = { width: 3, depth: 2.6, height: 2.5 };
export const TOWER_ROOFS = TOWERS.map((t, i) => {
  const s = i % 2 ? 1 : -1;
  const x = (t.minX + t.maxX) / 2;
  const z = (t.minZ + t.maxZ) / 2;
  const w = (t.maxX - t.minX) / 2;
  const d = (t.maxZ - t.minZ) / 2;
  return {
    hut: { x: x + s * (w - 2.2), z: z + d - 2 },
    cooler: { x: x - s * (w - 1.8), z: z - d + 1.7 },
  };
});

/** The air conditioners on the shops' roofs and the post office's, and a vent behind each lot. */
export const ROOF_COOLERS: Array<{ x: number; y: number; z: number; coolers: Spot[]; vent: Spot }> =
  [
    ...STOREFRONTS.map((_, i) => ({
      x: storefrontAt(i).x,
      y: shopHeight(i) + SHOP_SLAB,
      z: STOREFRONT_Z + SHOP_DEPTH - 4.6,
      many: 1 + (i % 2),
    })),
    {
      x: (POST_OFFICE.minX + POST_OFFICE.maxX) / 2,
      y: 6.6,
      z: (POST_OFFICE.minZ + POST_OFFICE.maxZ) / 2,
      many: 2,
    },
  ].map(({ x, y, z, many }) => ({
    x,
    y,
    z,
    coolers: Array.from({ length: many }, (_, i) => ({ x: x + (i - (many - 1) / 2) * 3.4, z })),
    vent: { x: x + 1.2, z: z - 2.4 },
  }));

/** Things standing on roofs, to walk round. */
export const ROOF_THINGS: Circle[] = [
  ...TOWER_ROOFS.flatMap(({ hut, cooler }) => [
    { ...hut, r: 2.1 },
    { ...cooler, r: 1.4 },
  ]),
  ...ROOF_COOLERS.flatMap(({ coolers, vent }) => [
    ...coolers.map((c) => ({ ...c, r: 1.25 })),
    { ...vent, r: 0.45 },
  ]),
  // The casino's air conditioners and water tank.
  { x: -9, z: -4, r: 1.7 },
  { x: -5, z: -4, r: 1.7 },
  { x: 8, z: 2, r: 1.7 },
  { x: 10, z: -6, r: 1.9 },
  // Chimneys.
  ...HOUSES.map((h) => {
    const turn = h.rotY - Math.PI / 2;
    const [lx, lz] = [-1.6, 2.6];
    return {
      x: h.x + lx * Math.cos(turn) + lz * Math.sin(turn),
      z: h.z - lx * Math.sin(turn) + lz * Math.cos(turn),
      r: 0.85,
    };
  }),
];

const SQUARE = 32;
interface Square {
  blocks: Block[];
  things: Circle[];
}
const NONE: Square = { blocks: [], things: [] };
let squares: Map<string, Square> | null = null;
/** What's by here: there are a couple of hundred buildings. */
function near(x: number, z: number): Square {
  if (!squares) {
    const made = (squares = new Map<string, Square>());
    const put = (r: Rect, add: (s: Square) => void) => {
      for (let i = Math.floor((r.minX - 3) / SQUARE); i <= Math.floor((r.maxX + 3) / SQUARE); i++)
        for (
          let j = Math.floor((r.minZ - 3) / SQUARE);
          j <= Math.floor((r.maxZ + 3) / SQUARE);
          j++
        ) {
          const key = `${i},${j}`;
          if (!made.has(key)) made.set(key, { blocks: [], things: [] });
          add(made.get(key)!);
        }
    };
    for (const b of SKYLINE) put(b, (s) => s.blocks.push(b));
    for (const c of ROOF_THINGS) put(round(c, 0), (s) => s.things.push(c));
  }
  return squares.get(`${Math.floor(x / SQUARE)},${Math.floor(z / SQUARE)}`) ?? NONE;
}
export const blocksNear = (x: number, z: number): readonly Block[] => near(x, z).blocks;

/** Whether a point's over a rectangle, or within `by` of it. */
export const overRect = (b: Rect, x: number, z: number, by = 0): boolean =>
  x > b.minX - by && x < b.maxX + by && z > b.minZ - by && z < b.maxZ + by;

/** How high a building's roof is at a point; for something this wide, at its highest under it. */
export function roofHeight(b: Block, x: number, z: number, spread = 0): number {
  if (!b.slope) return b.top;
  const { shape, across, eaves, over } = b.slope;
  const [lo, hi, at] = across === 'x' ? [b.minX, b.maxX, x] : [b.minZ, b.maxZ, z];
  const half = (hi - lo) / 2 + over;
  const d = Math.min(1, Math.max(0, Math.abs(at - (lo + hi) / 2) - spread) / half);
  return eaves + (b.top - eaves) * (shape === 'gable' ? 1 - d : Math.sqrt(1 - d * d));
}

// ------------------------------------------------------------------ up on them

/** The roof over a point that you could stand on, if there's one no higher than `below`. */
export function roofAt(x: number, z: number, below = Infinity): { block: Block; y: number } | null {
  let best: { block: Block; y: number } | null = null;
  for (const block of blocksNear(x, z)) {
    if (block.steep || !overRect(block, x, z)) continue;
    const y = roofHeight(block, x, z);
    if (y <= below && (!best || y > best.y)) best = { block, y };
  }
  return best;
}

/** You keep this far in from a roof's edge. */
const EDGE = 0.45;
/** The highest you can step up from one roof onto the next, and the furthest you'll drop down. */
const STEP_UP = 1.2;
const DROP = 7;

/** Whether you can stand here, up on a roof: not off its edge, nor in its chimney. */
export function onRoof(x: number, z: number): boolean {
  for (const [dx, dz] of [
    [EDGE, 0],
    [-EDGE, 0],
    [0, EDGE],
    [0, -EDGE],
  ] as const)
    if (!roofAt(x + dx, z + dz)) return false;
  return near(x, z).things.every((c) => Math.hypot(x - c.x, z - c.z) >= c.r);
}

/** Whether you can get from one spot to another without leaving the rooftops. */
export function roofStep(from: { x: number; z: number }, x: number, z: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(x - from.x, z - from.z) / 0.25));
  let y = roofAt(from.x, from.z)?.y;
  for (let i = 1; i <= n; i++) {
    const at = { x: from.x + ((x - from.x) * i) / n, z: from.z + ((z - from.z) * i) / n };
    const next = roofAt(at.x, at.z)?.y;
    if (next === undefined || !onRoof(at.x, at.z)) return false;
    if (y !== undefined && (next > y + STEP_UP || next < y - DROP)) return false;
    y = next;
  }
  return true;
}

/** Somewhere to stand on the roof under a point (`y` up), at least `clear` from it. */
export function roofSpot(
  x: number,
  z: number,
  y: number,
  clear = 0,
  free: (p: { x: number; z: number }) => boolean = () => true,
): { x: number; z: number } | null {
  const under = roofAt(x, z, y + 1);
  if (!under || under.y < y - 3) return null;
  for (let r = clear; r < clear + 4; r += 0.5)
    for (let k = 0; k < (r ? 12 : 1); k++) {
      const a = (k / 12) * Math.PI * 2;
      const p = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r };
      if (roofAt(p.x, p.z)?.block === under.block && onRoof(p.x, p.z) && free(p)) return p;
    }
  return null;
}

/** How near the edge you have to be to jump off it. */
const JUMP_REACH = 2.4;
/** Just past the edge of the roof you're on, the way you're facing (or near enough), if it's close. */
export function roofEdge(
  x: number,
  z: number,
  rotY: number,
): { x: number; y: number; z: number } | null {
  const here = roofAt(x, z);
  if (!here) return null;
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI])
    for (let d = 0.8; d <= JUMP_REACH + 1; d += 0.2) {
      const p = { x: x + Math.sin(rotY + turn) * d, z: z + Math.cos(rotY + turn) * d };
      if (blocksNear(p.x, p.z).some((b) => overRect(b, p.x, p.z, 0.9) && b.top > here.y - 3))
        continue;
      return { ...p, y: here.y + 0.8 };
    }
  return null;
}
