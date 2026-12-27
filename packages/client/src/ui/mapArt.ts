/**
 * The town map's picture, drawn once from the shared layout: grass, the
 * streets, the casino and its wings, the shops, the houses, the park, the
 * speedway's tracks and Chip Downs. Pins and street names are drawn over it
 * live (they stay upright while the minimap turns).
 */
import {
  BRIDGE,
  CASINO_FLOOR,
  CHIP_DOWNS,
  DEALERSHIP,
  MOD_SHOP,
  MOD_SHOP_BAY,
  POST_OFFICE,
  POST_OFFICE_BAY,
  POST_OFFICE_YARD,
  DOWNS_BARN,
  DOWNS_LAP,
  DOWNS_TRACK,
  FOUNTAIN,
  HOUSES,
  HOUSE_DEPTH,
  HOUSE_WIDTH,
  LANE_ROAD,
  PAINT_OBSTACLES,
  PARK,
  PARK_GATE,
  PARK_TREES,
  POND,
  ROAD,
  SHOP_DEPTH,
  SIDE_STREETS,
  STOREFRONTS,
  STOREFRONT_WIDTH,
  STOREFRONT_Z,
  STREET,
  MAIN_EAST,
  MAIN_WEST,
  BEACH,
  BEACH_PALMS,
  BIG_WHEEL,
  CONTAINER,
  CONTAINERS,
  FREIGHT_AISLES,
  FREIGHT_GATES,
  FREIGHT_YARD,
  PIER,
  PIER_HEAD,
  SHORE_X,
  SUNSHADES,
  WAREHOUSES,
  AIRFIELD,
  AIRFIELD_WAY,
  CONTROL_TOWER,
  HANGAR,
  LAKE,
  LIGHTHOUSE,
  RUNWAY,
  TOWERS,
  TRACKS,
  SPEEDWAY_ROUTES,
  roadLine,
  TRACK_IDS,
  VALET_LOT,
  downsPoint,
  storefrontAt,
  streetArea,
  type Rect,
  type SideStreet,
  PAINTBALL_LOT,
  RANGE_FLOOR,
  RANGE_GATE,
  RANGE_LANES,
  RANGE_LINE_Z,
  RANGE_LOT,
} from '@chip-chums/shared';
import { MAP_BOUNDS, MAP_SCALE, PICTURE, toPicture, type Point } from './mapLogic';

export const MAP_COLORS = {
  grass: '#38564a',
  sidewalk: '#a39fb2',
  road: '#4b4a5c',
  /** The curb: a dark line down either side of every road. */
  curb: '#2c2a3a',
  lawn: '#4f8a5c',
  yard: '#46705a',
  dirt: '#b98654',
  asphalt: '#5a586c',
  casino: '#8a3bc0',
  water: '#3f93d8',
};

type Box = readonly [number, number, number, number];
/** A rectangle of the world on the picture: its left, top, width and height. */
function boxOf(r: Rect): Box {
  const a = toPicture({ x: r.maxX, z: r.maxZ });
  const b = toPicture({ x: r.minX, z: r.minZ });
  return [a.px, a.py, b.px - a.px, b.py - a.py];
}

/** A filled rectangle of the world, its corners rounded by `round` meters. */
function rect(c: CanvasRenderingContext2D, r: Rect, color: string, round = 0): void {
  c.beginPath();
  c.roundRect(...boxOf(r), round * MAP_SCALE);
  c.fillStyle = color;
  c.fill();
}

/** A lighter (k > 0) or darker color. */
function tint(color: string, k: number): string {
  const n = parseInt(color.slice(1), 16);
  const to = k > 0 ? 255 : 0;
  const mix = [16, 8, 0].map((s) => {
    const v = (n >> s) & 255;
    return Math.round(v + (to - v) * Math.abs(k));
  });
  return `rgb(${mix.join(', ')})`;
}

/**
 * A building seen from above: a shadow on the ground to one side (longer the taller it is),
 * its walls, and its roof, set in a little, with a lit edge.
 */
function building(c: CanvasRenderingContext2D, r: Rect, roof: string, tall = 5): void {
  const [x, y, w, h] = boxOf(r);
  const cast = tall * 0.28 * MAP_SCALE;
  c.save();
  c.fillStyle = 'rgba(12, 10, 26, 0.34)';
  c.beginPath();
  c.moveTo(x, y + h);
  c.lineTo(x + cast, y + h + cast);
  c.lineTo(x + w + cast, y + h + cast);
  c.lineTo(x + w + cast, y + cast);
  c.lineTo(x + w, y);
  c.lineTo(x, y);
  c.fill();
  c.fillStyle = tint(roof, -0.45);
  c.fillRect(x, y, w, h);
  const e = Math.min(0.55 * MAP_SCALE, w / 6, h / 6);
  const top = c.createLinearGradient(x, y, x + w, y + h);
  top.addColorStop(0, tint(roof, 0.16));
  top.addColorStop(1, tint(roof, -0.12));
  c.fillStyle = top;
  c.fillRect(x + e, y + e, w - 2 * e, h - 2 * e);
  c.strokeStyle = tint(roof, 0.42);
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(x + e, y + h - e);
  c.lineTo(x + e, y + e);
  c.lineTo(x + w - e, y + e);
  c.stroke();
  c.restore();
}

/** A house: a pitched roof, one side in the light, its ridge along its longer way. */
function house(c: CanvasRenderingContext2D, r: Rect, roof: string): void {
  building(c, r, roof, 4);
  const [x, y, w, h] = boxOf(r);
  const mid = w >= h ? { x: x + w / 2, y: y + h / 2, l: (w - h) / 2 } : null;
  const half = Math.min(w, h) / 2;
  c.beginPath();
  if (mid) {
    c.moveTo(x, y + h);
    c.lineTo(x + half, mid.y);
    c.lineTo(x + w - half, mid.y);
    c.lineTo(x + w, y + h);
  } else {
    c.moveTo(x + w, y);
    c.lineTo(x + half, y + half);
    c.lineTo(x + half, y + h - half);
    c.lineTo(x + w, y + h);
  }
  c.closePath();
  c.fillStyle = 'rgba(12, 10, 26, 0.26)';
  c.fill();
}

/** A tree from above: a shadow, a dark crown and a lit side. */
function tree(c: CanvasRenderingContext2D, p: Point, r: number, color = '#3f7f4c'): void {
  const { px, py } = toPicture(p);
  const R = r * MAP_SCALE;
  for (const [dx, dy, k, fill] of [
    [0.35, 0.35, 1, 'rgba(12, 10, 26, 0.3)'],
    [0, 0, 1, tint(color, -0.28)],
    [-0.1, -0.1, 0.82, color],
    [-0.28, -0.28, 0.42, tint(color, 0.2)],
  ] as const) {
    c.beginPath();
    c.arc(px + dx * R, py + dy * R, R * k, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  }
}

/** A line down the middle of a road, from `a` to `b`. */
function centerLine(c: CanvasRenderingContext2D, a: Point, b: Point): void {
  const p = toPicture(a);
  const q = toPicture(b);
  c.save();
  c.setLineDash([2.6 * MAP_SCALE, 2.6 * MAP_SCALE]);
  c.lineWidth = 0.4 * MAP_SCALE;
  c.strokeStyle = 'rgba(255, 222, 120, 0.8)';
  c.beginPath();
  c.moveTo(p.px, p.py);
  c.lineTo(q.px, q.py);
  c.stroke();
  c.restore();
}

/** A line through world points, `width` meters wide. */
function path(
  c: CanvasRenderingContext2D,
  points: Point[],
  width: number,
  color: string,
  closed = false,
): void {
  c.beginPath();
  points.forEach((p, i) => {
    const { px, py } = toPicture(p);
    if (i) c.lineTo(px, py);
    else c.moveTo(px, py);
  });
  if (closed) c.closePath();
  c.lineWidth = width * MAP_SCALE;
  c.strokeStyle = color;
  c.lineJoin = c.lineCap = 'round';
  c.stroke();
}

function circle(c: CanvasRenderingContext2D, p: Point, r: number, color: string): void {
  const { px, py } = toPicture(p);
  c.beginPath();
  c.arc(px, py, r * MAP_SCALE, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}

/** The road down the middle of a side street (its sidewalks are the rest of its area). */
function laneRoad(street: SideStreet): Rect {
  const area = streetArea(street);
  const half = LANE_ROAD / 2;
  return street.along === 'z'
    ? { ...area, minX: street.at - half, maxX: street.at + half }
    : { ...area, minZ: street.at - half, maxZ: street.at + half };
}

const grown = (r: Rect, by: number): Rect => ({
  minX: r.minX - by,
  maxX: r.maxX + by,
  minZ: r.minZ - by,
  maxZ: r.maxZ + by,
});

/** How far a spot is from the speedway's tracks and the roads to them. */
const fromTracks = (p: Point) =>
  Math.min(
    ...[
      ...TRACK_IDS.map((id) => TRACKS[id]),
      ...SPEEDWAY_ROUTES.map((r) => ({ line: roadLine(r), width: r.width })),
    ].flatMap((t) => t.line.map((q) => Math.hypot(q.x - p.x, q.z - p.z) - t.width / 2)),
  );

/** Open ground: patches of lighter and darker green, and trees out where nothing's built. */
function countryside(c: CanvasRenderingContext2D, built: readonly Rect[]): void {
  c.fillStyle = MAP_COLORS.grass;
  c.fillRect(0, 0, PICTURE.w, PICTURE.h);
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const { minX, maxX, minZ, maxZ } = MAP_BOUNDS;
  const anywhere = () => ({
    x: minX + random() * (maxX - minX),
    z: minZ + random() * (maxZ - minZ),
  });
  for (let i = 0; i < 90; i++) {
    const { px, py } = toPicture(anywhere());
    const r = (14 + random() * 30) * MAP_SCALE;
    const g = c.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, i % 2 ? 'rgba(120, 170, 110, 0.12)' : 'rgba(16, 26, 40, 0.14)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = g;
    c.fillRect(px - r, py - r, 2 * r, 2 * r);
  }
  const greens = ['#3f7f4c', '#4a8a4e', '#37734c'];
  for (let i = 0; i < 1100; i++) {
    const p = anywhere();
    const r = 1.4 + random() * 1.3;
    if (
      built.some(
        (b) => p.x > b.minX - r && p.x < b.maxX + r && p.z > b.minZ - r && p.z < b.maxZ + r,
      )
    )
      continue;
    if (fromTracks(p) < r + 5) continue;
    tree(c, p, r, greens[i % 3]);
  }
}

/** Draw the whole town into a new canvas. */
export function drawTownPicture(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE.w;
  canvas.height = PICTURE.h;
  const c = canvas.getContext('2d')!;
  const main: Rect = { ...STREET, minX: MAIN_WEST, maxX: MAIN_EAST };
  const homes = HOUSES.map((home) => {
    // Wide along its street, deep away from it.
    const along = Math.abs(Math.sin(home.rotY)) > 0.5 ? 'z' : 'x';
    const [hw, hd] =
      along === 'x' ? [HOUSE_WIDTH / 2, HOUSE_DEPTH / 2] : [HOUSE_DEPTH / 2, HOUSE_WIDTH / 2];
    return {
      roof: home.roof,
      at: { minX: home.x - hw, maxX: home.x + hw, minZ: home.z - hd, maxZ: home.z + hd },
    };
  });
  const shops = STOREFRONTS.map((shop, i) => {
    const { x } = storefrontAt(i);
    return {
      color: shop.color,
      at: {
        minX: x - STOREFRONT_WIDTH / 2 + 0.3,
        maxX: x + STOREFRONT_WIDTH / 2 - 0.3,
        minZ: STOREFRONT_Z,
        maxZ: STOREFRONT_Z + SHOP_DEPTH,
      },
    };
  });
  const showroom: Rect = {
    minX: DEALERSHIP.x - DEALERSHIP.width / 2,
    maxX: DEALERSHIP.x + DEALERSHIP.width / 2,
    minZ: DEALERSHIP.minZ,
    maxZ: DEALERSHIP.maxZ,
  };
  const casino = [CASINO_FLOOR.bounds, ...(CASINO_FLOOR.wings ?? []).map((w) => w.bounds)].map(
    (r) => grown(r, 1),
  );
  countryside(c, [
    main,
    ...SIDE_STREETS.map(streetArea),
    ...homes.map((h) => grown(h.at, 3)),
    ...shops.map((s) => s.at),
    ...casino,
    showroom,
    MOD_SHOP,
    CHIP_DOWNS,
    DOWNS_BARN,
    PAINTBALL_LOT,
    RANGE_LOT,
    PARK,
    VALET_LOT,
    POST_OFFICE,
    POST_OFFICE_YARD,
    { ...AIRFIELD, minZ: HANGAR.minZ },
    ...TOWERS,
    ...WAREHOUSES,
    FREIGHT_YARD,
    ...FREIGHT_GATES,
    { ...MAP_BOUNDS, maxX: BEACH.maxX },
    grown({ minX: LAKE.x, maxX: LAKE.x, minZ: LAKE.z, maxZ: LAKE.z }, LAKE.r + 4),
  ]);

  // The sea and the beach, with the pier out over the water.
  rect(c, { ...MAP_BOUNDS, maxX: SHORE_X + 3 }, MAP_COLORS.water);
  rect(c, { ...MAP_BOUNDS, minX: SHORE_X, maxX: SHORE_X + 5 }, '#a9d8e6');
  rect(c, { ...MAP_BOUNDS, minX: SHORE_X + 3, maxX: BEACH.maxX }, '#e2cf9c');
  for (const r of [PIER, PIER_HEAD]) rect(c, r, '#b08a5e');
  circle(c, BIG_WHEEL, 9, '#e8414b');
  circle(c, BIG_WHEEL, 7, '#fff2c4');
  circle(c, BIG_WHEEL, 2, '#e8414b');
  SUNSHADES.forEach((s, i) => circle(c, s, 1.6, ['#e8414b', '#4b8bff', '#ffc83d'][i % 3]!));

  // Chip Freight: the aisles, and the containers between them.
  rect(c, FREIGHT_YARD, MAP_COLORS.asphalt);
  for (const r of [...FREIGHT_AISLES, ...FREIGHT_GATES]) rect(c, r, MAP_COLORS.road);
  CONTAINERS.forEach(({ x, z }, i) =>
    rect(
      c,
      {
        minX: x - CONTAINER.long / 2,
        maxX: x + CONTAINER.long / 2,
        minZ: z - CONTAINER.wide / 2,
        maxZ: z + CONTAINER.wide / 2,
      },
      ['#c0503f', '#3f78b0', '#d9a03a', '#4f8f62'][(i * 5) % 4]!,
    ),
  );

  // Chip Field: mown grass, the apron and its way in, and the runway. And the lake.
  rect(c, AIRFIELD, MAP_COLORS.lawn, 3);
  rect(c, { minX: -150, maxX: 30, minZ: AIRFIELD.minZ, maxZ: 390 }, '#a5a0b2');
  rect(c, AIRFIELD_WAY, '#a5a0b2');
  for (const x of [-140, 20])
    rect(c, { minX: x - 7, maxX: x + 7, minZ: 390, maxZ: RUNWAY.minZ }, MAP_COLORS.road);
  rect(c, RUNWAY, MAP_COLORS.road);
  const mid = (RUNWAY.minZ + RUNWAY.maxZ) / 2;
  for (let x = RUNWAY.minX + 20; x < RUNWAY.maxX - 20; x += 14)
    rect(c, { minX: x, maxX: x + 7, minZ: mid - 0.6, maxZ: mid + 0.6 }, '#ffffff');
  circle(c, LAKE, LAKE.r + 3, '#c9b48a');
  circle(c, LAKE, LAKE.r, MAP_COLORS.water);
  circle(c, LIGHTHOUSE, 10, '#5d9a5a');

  // The speedway's grounds, its roads between the gate and the tracks, and the tracks: each
  // with a pale edge.
  // Mown grass following the tracks, fading into the country round it.
  const mown = tint(MAP_COLORS.lawn, -0.26);
  c.save();
  c.filter = `blur(${3 * MAP_SCALE}px)`;
  for (const id of TRACK_IDS) {
    path(c, TRACKS[id].line, TRACKS[id].width + 22, mown, true);
    c.fillStyle = mown;
    c.fill();
  }
  c.restore();
  for (const r of SPEEDWAY_ROUTES) path(c, roadLine(r), r.width + 1.4, MAP_COLORS.curb);
  for (const r of SPEEDWAY_ROUTES) path(c, roadLine(r), r.width, MAP_COLORS.asphalt);
  for (const id of TRACK_IDS) {
    const t = TRACKS[id];
    const dirt = t.surface === 'dirt';
    path(c, t.line, t.width + 2.4, dirt ? '#8a6038' : '#e9e6f0', true);
    path(c, t.line, t.width, dirt ? MAP_COLORS.dirt : MAP_COLORS.road, true);
  }

  // The Pretzel's bridge, over its other road.
  const { way, reach } = BRIDGE;
  const deck = [-reach, reach].map((d) => ({ x: BRIDGE.x + way.x * d, z: BRIDGE.z + way.z * d }));
  path(c, deck, TRACKS.pretzel.width + 3.4, '#e9e6f0');
  path(c, deck, TRACKS.pretzel.width, MAP_COLORS.road);

  // Chip Downs: the lot, the oval between its rails, and the barn.
  rect(c, CHIP_DOWNS, MAP_COLORS.lawn, 2);
  const oval = Array.from({ length: 120 }, (_, i) => downsPoint((i / 120) * DOWNS_LAP));
  path(c, oval, DOWNS_TRACK.width + 1.6, '#f0ece2', true);
  path(c, oval, DOWNS_TRACK.width, MAP_COLORS.dirt, true);
  building(c, DOWNS_BARN, '#b8323a');

  // Paintball's dirt field, and the range: its counter, and its lanes down the grass.
  rect(c, PAINTBALL_LOT, '#a77d55', 2);
  for (const o of PAINT_OBSTACLES)
    if (
      o.x > PAINTBALL_LOT.minX &&
      o.x < PAINTBALL_LOT.maxX &&
      o.z > PAINTBALL_LOT.minZ &&
      o.z < PAINTBALL_LOT.maxZ
    )
      circle(c, o, Math.max(0.8, o.r), '#6f4f3a');
  rect(c, RANGE_LOT, MAP_COLORS.lawn, 2);
  rect(c, { ...RANGE_FLOOR, minZ: RANGE_LINE_Z - 0.4 }, '#c1b49c');
  rect(c, RANGE_GATE, '#c1b49c');
  for (const lane of RANGE_LANES)
    rect(
      c,
      { minX: lane.x - 0.25, maxX: lane.x + 0.25, minZ: RANGE_LOT.minZ + 5, maxZ: RANGE_LINE_Z },
      'rgba(255, 255, 255, 0.3)',
    );

  // The park: lawn, paths, the pond with its bank, the fountain, and the trees.
  rect(c, PARK, MAP_COLORS.lawn, 2);
  const gate = { x: (PARK_GATE.minX + PARK_GATE.maxX) / 2, z: PARK_GATE.minZ };
  path(c, [gate, FOUNTAIN], 3.4, '#d3c6a8');
  circle(c, FOUNTAIN, FOUNTAIN.r + 4, '#d3c6a8');
  circle(c, FOUNTAIN, FOUNTAIN.r + 1.2, '#d9668a');
  circle(c, FOUNTAIN, FOUNTAIN.r, '#f1ead8');
  circle(c, FOUNTAIN, FOUNTAIN.r - 0.6, '#6cc0ee');
  circle(c, POND, POND.r + 0.8, '#c9b48a');
  circle(c, POND, POND.r, MAP_COLORS.water);
  circle(c, { x: POND.x + 0.9, z: POND.z + 0.9 }, POND.r * 0.62, tint(MAP_COLORS.water, 0.16));

  // Yards, streets with their sidewalks, then the roads on them, curbs first.
  for (const h of homes) rect(c, grown(h.at, 2.6), MAP_COLORS.yard, 1.2);
  rect(c, main, MAP_COLORS.sidewalk);
  for (const street of SIDE_STREETS) rect(c, streetArea(street), MAP_COLORS.sidewalk);
  const roads = [
    { minX: MAIN_WEST, maxX: MAIN_EAST, minZ: ROAD.minZ, maxZ: ROAD.maxZ },
    ...SIDE_STREETS.map(laneRoad),
  ];
  for (const r of roads) rect(c, grown(r, 0.45), MAP_COLORS.curb);
  for (const r of roads) rect(c, r, MAP_COLORS.road);
  // Center lines down every road.
  const mainZ = (ROAD.minZ + ROAD.maxZ) / 2;
  centerLine(c, { x: MAIN_WEST, z: mainZ }, { x: MAIN_EAST, z: mainZ });
  for (const st of SIDE_STREETS)
    centerLine(
      c,
      st.along === 'z' ? { x: st.at, z: st.from } : { x: st.from, z: st.at },
      st.along === 'z' ? { x: st.at, z: st.to } : { x: st.to, z: st.at },
    );
  // The casino's crosswalk.
  for (let x = -1.9; x < 1.9; x += 1.05)
    rect(
      c,
      { minX: x, maxX: x + 0.6, minZ: ROAD.minZ, maxZ: ROAD.maxZ },
      'rgba(255, 255, 255, 0.8)',
    );
  // The valet lot and its bays.
  rect(c, VALET_LOT, MAP_COLORS.asphalt, 0.8);
  for (let x = VALET_LOT.minX + 3; x < VALET_LOT.maxX - 1; x += 3.6)
    rect(
      c,
      { minX: x, maxX: x + 0.3, minZ: VALET_LOT.minZ + 0.6, maxZ: VALET_LOT.minZ + 5.6 },
      'rgba(255, 255, 255, 0.55)',
    );

  // Buildings: the wings, then the casino over them with its gold trim; the rest of the town.
  for (const r of casino.slice(1)) building(c, r, '#6a2f98', 8);
  building(c, casino[0]!, MAP_COLORS.casino, 14);
  c.strokeStyle = '#ffd02e';
  c.lineWidth = 0.6 * MAP_SCALE;
  const [x, y, w, h] = boxOf(grown(casino[0]!, -1.3));
  c.strokeRect(x, y, w, h);
  for (const s of shops) building(c, s.at, s.color, 8);
  building(c, showroom, '#79c6ee', 6);
  rect(c, MOD_SHOP_BAY, MAP_COLORS.asphalt);
  building(c, MOD_SHOP, '#ff7a3d', 6);
  rect(c, POST_OFFICE_YARD, MAP_COLORS.sidewalk);
  rect(c, POST_OFFICE_BAY, MAP_COLORS.asphalt);
  building(c, POST_OFFICE, '#c25a41', 6);
  for (const h of homes) house(c, h.at, h.roof);
  for (const t of TOWERS) building(c, t, t.color, t.height * 0.6);
  for (const w of WAREHOUSES) building(c, w, w.color, w.height);
  building(c, HANGAR, '#c0395b', 8);
  circle(c, CONTROL_TOWER, CONTROL_TOWER.r + 0.6, '#f1ecf7');
  circle(c, CONTROL_TOWER, CONTROL_TOWER.r - 0.8, '#e8414b');
  circle(c, LIGHTHOUSE, LIGHTHOUSE.r + 0.6, '#f3f0ff');
  circle(c, LIGHTHOUSE, LIGHTHOUSE.r - 0.8, '#e8414b');
  for (const p of BEACH_PALMS) tree(c, p, 2, '#4a9652');
  for (const t of PARK_TREES) {
    // (The one with the heart in it is twice the size, and in blossom.)
    const grand = t.r > 1;
    tree(c, t, grand ? 5 : 2.3, grand ? '#ff9ec7' : '#4a9652');
  }
  return canvas;
}

/** The names of the streets, and where to write them (along each street, in the middle). */
export function streetLabels(): Array<Point & { name: string; along: 'x' | 'z' }> {
  return [
    { name: 'MAIN ST', x: -70, z: (ROAD.minZ + ROAD.maxZ) / 2, along: 'x' as const },
    ...SIDE_STREETS.map((s) => {
      // In the middle, but for Birch Lane: Speedway Drive's name is there.
      const mid = s.from + (s.to - s.from) * (s.id === 'birch' ? 0.24 : 0.5);
      return {
        name: s.name,
        along: s.along,
        ...(s.along === 'z' ? { x: s.at, z: mid } : { x: mid, z: s.at }),
      };
    }),
  ];
}
