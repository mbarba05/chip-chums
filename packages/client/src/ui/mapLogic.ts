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
  DEALERSHIP,
  DOWNS_TRACK,
  DOWNS_WINDOW,
  FOUNTAIN,
  JOB_BOARD,
  SHOP_INTERIORS,
  SPEEDWAY,
  VALET_LOT,
} from '@chip-chums/shared';

/** The world area the map covers (x and z, in meters): the whole town, with a margin. */
export const MAP_BOUNDS = { minX: -110, maxX: 270, minZ: -78, maxZ: 236 };
/** Picture pixels per meter. */
export const MAP_SCALE = 3;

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

/** "45 m", "1.2 km". */
export function distanceText(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

export interface Landmark extends Point {
  icon: string;
  name: string;
}

const SHOP_PINS: Record<string, { icon: string; name: string }> = {
  salon: { icon: '✂️', name: 'Critter Cuts' },
  mart: { icon: '🛒', name: 'Corner Mart' },
  tailor: { icon: '👕', name: 'Threads' },
};

/** The places with a pin on the map. */
export const LANDMARKS: Landmark[] = [
  // In the middle of the building, clear of the job board by the front doors.
  { icon: '🎰', name: 'Chip Chums Casino', x: 0, z: 0 },
  { icon: '🏇', name: 'Chip Downs', x: DOWNS_TRACK.x, z: DOWNS_TRACK.z },
  { icon: '🎟️', name: 'Track Window', x: DOWNS_WINDOW.x, z: DOWNS_WINDOW.z },
  {
    icon: '🏁',
    name: 'Chip Speedway',
    x: (SPEEDWAY.minX + SPEEDWAY.maxX) / 2,
    z: (SPEEDWAY.minZ + SPEEDWAY.maxZ) / 2,
  },
  { icon: '🌳', name: 'Chip Park', x: FOUNTAIN.x, z: FOUNTAIN.z },
  {
    icon: '🚗',
    name: 'Chip Motors',
    x: DEALERSHIP.x,
    z: (DEALERSHIP.minZ + DEALERSHIP.maxZ) / 2,
  },
  {
    icon: '🅿️',
    name: 'Valet lot',
    x: (VALET_LOT.minX + VALET_LOT.maxX) / 2,
    z: (VALET_LOT.minZ + VALET_LOT.maxZ) / 2,
  },
  { icon: '📋', name: 'Job board', x: JOB_BOARD.x, z: JOB_BOARD.z },
  ...SHOP_INTERIORS.map((s) => ({
    ...SHOP_PINS[s.kind]!,
    x: s.doorX,
    z: (s.room.minZ + s.room.maxZ) / 2,
  })),
];

/** Whether a world point is on the map at all. */
export const onMap = (p: Point) =>
  p.x >= MAP_BOUNDS.minX &&
  p.x <= MAP_BOUNDS.maxX &&
  p.z >= MAP_BOUNDS.minZ &&
  p.z <= MAP_BOUNDS.maxZ;
