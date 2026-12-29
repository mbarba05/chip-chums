/**
 * The town map's geometry: where the world lands on the picture, how the
 * minimap turns with the camera, and the places worth a pin.
 *
 * Map coordinates put +z ("north": the casino's front, Oak Street) up, seen from above,
 * which puts +x on the left: u = −x, v = −z, in meters. (Drawn with +x to the right it
 * would be the world's mirror image, and turn the wrong way.) The town is
 * drawn once into a picture covering MAP_BOUNDS; the minimap shows a circle of
 * it round you, turned so that the way the camera looks is up.
 */
import {
  AIRFIELD,
  BAY,
  MOORINGS,
  DEALERSHIP,
  HANGAR,
  MOD_SHOP,
  SHOWROOM,
  POST_OFFICE,
  DOWNS_TRACK,
  DOWNS_WINDOW,
  FOUNTAIN,
  JOB_BOARD,
  SLICK,
  SHOP_INTERIORS,
  SPEEDWAY,
  VALET_LOT,
  MAIN_EAST,
  MAIN_WEST,
  BEACH,
  BIG_WHEEL,
  DOWNTOWN,
  FREIGHT_YARD,
  PIER,
  PIER_HEAD,
  PAINTBALL_LOT,
  RANGE_LOT,
  CASINO_FLOOR,
  CHIP_DOWNS,
  PARK,
  SHORE_X,
  SIDE_STREETS,
  STREET,
  roomOf,
  streetArea,
  type Rect,
} from '@chip-chums/shared';

/** The world area the map covers (x and z, in meters): the whole town, and the bay. */
export const MAP_BOUNDS = { minX: BAY.minX, maxX: 340, minZ: -78, maxZ: 470 };
/** Picture pixels per meter. */
export const MAP_SCALE = 5;

export interface Point {
  x: number;
  z: number;
}

/** Where a world point lands on the town picture, in its pixels. */
export function toPicture(p: Point): { px: number; py: number } {
  return {
    px: (MAP_BOUNDS.maxX - p.x) * MAP_SCALE,
    py: (MAP_BOUNDS.maxZ - p.z) * MAP_SCALE,
  };
}

/** Past the picture's edges it's open sea from here on (its left side, in picture pixels). */
export const OPEN_SEA = (MAP_BOUNDS.maxX - SHORE_X) * MAP_SCALE;

/** The picture's size in pixels. */
export const PICTURE = {
  w: Math.ceil((MAP_BOUNDS.maxX - MAP_BOUNDS.minX) * MAP_SCALE),
  h: Math.ceil((MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ) * MAP_SCALE),
};

/**
 * How far to turn the map (canvas rotation, radians) so the camera's view points up.
 * The camera looks along (−sin yaw, −cos yaw) in the world: on the map that's
 * (sin yaw, cos yaw), which a turn of π + yaw brings to straight up.
 */
export const mapTurn = (yaw: number) => Math.PI + yaw;

/**
 * Where a world point shows on the minimap, relative to its center (screen pixels,
 * y down), with you at the center, the camera's view up, and `pxPerMeter` zoom.
 */
export function onMinimap(
  p: Point,
  you: Point,
  yaw: number,
  pxPerMeter: number,
): { sx: number; sy: number } {
  const u = -(p.x - you.x) * pxPerMeter;
  const v = -(p.z - you.z) * pxPerMeter;
  const a = mapTurn(yaw);
  return { sx: u * Math.cos(a) - v * Math.sin(a), sy: u * Math.sin(a) + v * Math.cos(a) };
}

/**
 * A point that's off the edge of a round map, pulled in to sit on its rim (so a pin far
 * away still shows which way to go). Returns the spot and whether it was pulled in.
 */
export function onRim(
  s: { sx: number; sy: number },
  radius: number,
): { sx: number; sy: number; clipped: boolean } {
  const d = Math.hypot(s.sx, s.sy);
  if (d <= radius) return { ...s, clipped: false };
  return { sx: (s.sx / d) * radius, sy: (s.sy / d) * radius, clipped: true };
}

const within = (r: Rect, p: Point) =>
  p.x >= r.minX && p.x <= r.maxX && p.z >= r.minZ && p.z <= r.maxZ;

/** Where you are, in a word or two: the place, or else the street (null out in between). */
export function placeName(p: Point): string | null {
  const shop = SHOP_INTERIORS.find((s) => within(s.room, p));
  if (shop) return SHOP_PINS[shop.kind]!.name;
  if (roomOf(CASINO_FLOOR, p.x, p.z)) return 'Chip Chums Casino';
  const places: Array<[Rect, string]> = [
    [SHOWROOM, 'Chip Motors'],
    [MOD_SHOP, 'Chip Customs'],
    [PARK, 'Chip Park'],
    [SPEEDWAY, 'Chip Speedway'],
    [CHIP_DOWNS, 'Chip Downs'],
    [RANGE_LOT, 'Chip Range'],
    [PAINTBALL_LOT, 'Paintball'],
    [VALET_LOT, 'Valet lot'],
    [{ ...AIRFIELD, minZ: HANGAR.minZ }, 'Chip Field'],
    [DOWNTOWN, 'Downtown'],
    [FREIGHT_YARD, 'Chip Freight'],
    [BEACH, 'Chip Beach'],
    [PIER, 'The pier'],
    [PIER_HEAD, 'The pier'],
    [BAY, 'The sea'],
    [{ ...STREET, minX: MAIN_WEST, maxX: MAIN_EAST }, 'Main Street'],
  ];
  const place = places.find(([r]) => within(r, p));
  if (place) return place[1];
  return SIDE_STREETS.find((s) => within(streetArea(s), p))?.name ?? null;
}

/** The minimap's zoom (pixels a meter) for how fast you're going: further out in a car. */
export const miniZoom = (speed: number) => 2.1 - 0.85 * Math.min(1, Math.max(0, (speed - 9) / 16));

/** "45 m", "1.2 km". */
export function distanceText(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

export interface Landmark extends Point {
  icon: string;
  name: string;
  /** A small place (a shop, the job board): its name shows when you zoom in or point at it. */
  minor?: boolean;
}

const SHOP_PINS: Record<string, { icon: string; name: string }> = {
  salon: { icon: '✂️', name: 'Critter Cuts' },
  mart: { icon: '🛒', name: 'Corner Mart' },
  tailor: { icon: '👕', name: 'Threads' },
  gym: { icon: '💪', name: 'Paw Power Gym' },
  bank: { icon: '🏦', name: 'Acorn Bank' },
};

/** The places with a pin on the map. */
export const LANDMARKS: Landmark[] = [
  // In the middle of the building, clear of the job board by the front doors.
  { icon: '🎰', name: 'Chip Chums Casino', x: 0, z: 0 },
  { icon: '🏇', name: 'Chip Downs', x: DOWNS_TRACK.x, z: DOWNS_TRACK.z },
  { icon: '🎟️', name: 'Track Window', x: DOWNS_WINDOW.x, z: DOWNS_WINDOW.z, minor: true },
  {
    icon: '🏁',
    name: 'Chip Speedway',
    x: (SPEEDWAY.minX + SPEEDWAY.maxX) / 2,
    z: (SPEEDWAY.minZ + SPEEDWAY.maxZ) / 2,
  },
  {
    icon: '✈️',
    name: 'Chip Field',
    x: (HANGAR.minX + HANGAR.maxX) / 2 + 20,
    z: 372,
  },
  {
    icon: '🏙️',
    name: 'Downtown',
    x: (DOWNTOWN.minX + DOWNTOWN.maxX) / 2,
    z: (DOWNTOWN.minZ + DOWNTOWN.maxZ) / 2,
  },
  { icon: '🏖️', name: 'Chip Beach', x: (BEACH.minX + BEACH.maxX) / 2, z: 215 },
  { icon: '🎡', name: 'The Pier', x: BIG_WHEEL.x, z: BIG_WHEEL.z },
  { icon: '🚤', name: 'Boats', x: MOORINGS[1]!.x, z: MOORINGS[1]!.z, minor: true },
  {
    icon: '📦',
    name: 'Chip Freight',
    x: (FREIGHT_YARD.minX + FREIGHT_YARD.maxX) / 2,
    z: (FREIGHT_YARD.minZ + FREIGHT_YARD.maxZ) / 2,
  },
  { icon: '🌳', name: 'Chip Park', x: FOUNTAIN.x, z: FOUNTAIN.z },
  {
    icon: '🎯',
    name: 'Chip Range',
    x: (RANGE_LOT.minX + RANGE_LOT.maxX) / 2,
    z: (RANGE_LOT.minZ + RANGE_LOT.maxZ) / 2,
  },
  {
    icon: '🚧',
    name: 'Paintball',
    x: (PAINTBALL_LOT.minX + PAINTBALL_LOT.maxX) / 2,
    z: (PAINTBALL_LOT.minZ + PAINTBALL_LOT.maxZ) / 2,
  },
  {
    icon: '📮',
    name: 'Post Office',
    x: (POST_OFFICE.minX + POST_OFFICE.maxX) / 2,
    z: (POST_OFFICE.minZ + POST_OFFICE.maxZ) / 2,
  },
  {
    icon: '🚗',
    name: 'Chip Motors',
    x: DEALERSHIP.x,
    z: (DEALERSHIP.minZ + DEALERSHIP.maxZ) / 2,
  },
  {
    icon: '🔧',
    name: 'Chip Customs',
    x: (MOD_SHOP.minX + MOD_SHOP.maxX) / 2,
    z: (MOD_SHOP.minZ + MOD_SHOP.maxZ) / 2,
  },
  {
    icon: '🅿️',
    name: 'Valet lot',
    x: (VALET_LOT.minX + VALET_LOT.maxX) / 2,
    z: (VALET_LOT.minZ + VALET_LOT.maxZ) / 2,
    minor: true,
  },
  { icon: '📋', name: 'Job board', x: JOB_BOARD.x, z: JOB_BOARD.z, minor: true },
  { icon: '🕶️', name: 'Slick', x: SLICK.x, z: SLICK.z, minor: true },
  ...SHOP_INTERIORS.map((s) => ({
    ...SHOP_PINS[s.kind]!,
    x: s.doorX,
    z: (s.room.minZ + s.room.maxZ) / 2,
    minor: true,
  })),
];

/** Whether a world point is on the map at all. */
export const onMap = (p: Point) =>
  p.x >= MAP_BOUNDS.minX &&
  p.x <= MAP_BOUNDS.maxX &&
  p.z >= MAP_BOUNDS.minZ &&
  p.z <= MAP_BOUNDS.maxZ;

/** A box on the screen (x, y its top-left), in pixels. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Box, b: Box, gap = 2) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/**
 * Where to write each label so none overlap, most important first: under its spot, else
 * above, right or left of it. A label with no room anywhere is left out (zooming in makes
 * room). `taken` are boxes already drawn (the icons) that labels mustn't cover either.
 * Returns each placed label's box, in the order given (null: left out).
 */
export function placeLabels(
  labels: ReadonlyArray<{ x: number; y: number; w: number; h: number }>,
  taken: readonly Box[] = [],
  /** How far from its spot a label sits (past the icon). */
  offset = 12,
): Array<Box | null> {
  const placed: Box[] = [];
  return labels.map(({ x, y, w, h }) => {
    const candidates: Box[] = [
      { x: x - w / 2, y: y + offset, w, h },
      { x: x - w / 2, y: y - offset - h, w, h },
      { x: x + offset, y: y - h / 2, w, h },
      { x: x - offset - w, y: y - h / 2, w, h },
    ];
    const box = candidates.find(
      (b) => !placed.some((p) => overlaps(b, p)) && !taken.some((t) => overlaps(b, t, 0)),
    );
    if (!box) return null;
    placed.push(box);
    return box;
  });
}

/** Big-map zoom: how far you can zoom in, and each wheel step. */
export const BIG_ZOOM = { min: 1, max: 5, step: 1.25 };

/**
 * Zoom the big map by `factor` about a point on screen (so what's under the cursor stays
 * there). `view` is the picture point at the canvas middle and the zoom.
 */
export function zoomAbout(
  view: { cx: number; cy: number; zoom: number },
  factor: number,
  at: { px: number; py: number },
): { cx: number; cy: number; zoom: number } {
  const zoom = Math.min(BIG_ZOOM.max, Math.max(BIG_ZOOM.min, view.zoom * factor));
  const f = view.zoom / zoom;
  return { cx: at.px + (view.cx - at.px) * f, cy: at.py + (view.cy - at.py) * f, zoom };
}
