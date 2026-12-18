/**
 * The town map's picture, drawn once from the shared layout: grass, the
 * streets, the casino and its wings, the shops, the houses, the park, the
 * speedway's tracks and Chip Downs. Pins and street names are drawn over it
 * live (they stay upright while the minimap turns).
 */
import {
  CASINO_FLOOR,
  CHIP_DOWNS,
  DEALERSHIP,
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
  PARK,
  POND,
  ROAD,
  SHOP_DEPTH,
  SIDE_STREETS,
  SPEEDWAY,
  STOREFRONTS,
  STOREFRONT_WIDTH,
  STOREFRONT_Z,
  STREET,
  TOWN_EDGE,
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
  RANGE_LINE_Z,
  RANGE_LOT,
} from '@chip-chums/shared';
import { MAP_SCALE, PICTURE, toPicture, type Point } from './mapLogic';

export const MAP_COLORS = {
  grass: '#2c5a3a',
  sidewalk: '#8a86a3',
  road: '#3b3650',
  lawn: '#3f8a52',
  dirt: '#b07a4a',
  asphalt: '#55506e',
  casino: '#6a2f8f',
  water: '#4b8bff',
};

/** A filled rectangle of the world; with `edge`, outlined in it too (buildings). */
function rect(c: CanvasRenderingContext2D, r: Rect, color: string, edge?: string): void {
  const a = toPicture({ x: r.minX, z: r.maxZ });
  const b = toPicture({ x: r.maxX, z: r.minZ });
  const box = [
    Math.min(a.px, b.px),
    Math.min(a.py, b.py),
    Math.abs(b.px - a.px),
    Math.abs(b.py - a.py),
  ] as const;
  c.fillStyle = color;
  c.fillRect(...box);
  if (!edge) return;
  c.lineWidth = 2;
  c.strokeStyle = edge;
  c.strokeRect(box[0] + 1, box[1] + 1, box[2] - 2, box[3] - 2);
}

/** A dashed yellow line down the middle of a road, from `a` to `b`. */
function centerLine(c: CanvasRenderingContext2D, a: Point, b: Point): void {
  const p = toPicture(a);
  const q = toPicture(b);
  c.save();
  c.setLineDash([10, 10]);
  c.lineWidth = 1.5;
  c.strokeStyle = 'rgba(255, 216, 77, 0.6)';
  c.beginPath();
  c.moveTo(p.px, p.py);
  c.lineTo(q.px, q.py);
  c.stroke();
  c.restore();
}

/** Buildings' outlines: a dark edge so they stand off the ground. */
const EDGE = 'rgba(20, 12, 32, 0.55)';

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

/** Draw the whole town into a new canvas. */
export function drawTownPicture(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE.w;
  canvas.height = PICTURE.h;
  const c = canvas.getContext('2d')!;
  c.fillStyle = MAP_COLORS.grass;
  c.fillRect(0, 0, canvas.width, canvas.height);

  // The speedway's grounds and its three tracks.
  rect(c, SPEEDWAY, '#356b44');
  // Its roads between the gate and the tracks, under the tracks.
  for (const r of SPEEDWAY_ROUTES) path(c, roadLine(r), r.width, MAP_COLORS.asphalt);
  for (const id of TRACK_IDS) {
    const t = TRACKS[id];
    path(c, t.line, t.width, t.surface === 'dirt' ? MAP_COLORS.dirt : MAP_COLORS.asphalt, true);
  }

  // Chip Downs: the lot, the oval, and the barn.
  rect(c, CHIP_DOWNS, MAP_COLORS.lawn);
  const oval = Array.from({ length: 120 }, (_, i) => downsPoint((i / 120) * DOWNS_LAP));
  path(c, oval, DOWNS_TRACK.width, MAP_COLORS.dirt, true);
  rect(c, DOWNS_BARN, '#b8323a', EDGE);

  // The lot out west, fenced off for now.
  rect(c, PAINTBALL_LOT, MAP_COLORS.dirt, EDGE);
  rect(c, RANGE_LOT, MAP_COLORS.lawn, EDGE);
  rect(c, { ...RANGE_FLOOR, minZ: RANGE_LINE_Z - 0.4 }, MAP_COLORS.sidewalk);
  rect(c, RANGE_GATE, MAP_COLORS.sidewalk);

  // The park: lawn, the pond and the fountain.
  rect(c, PARK, MAP_COLORS.lawn);
  circle(c, POND, POND.r, MAP_COLORS.water);
  circle(c, FOUNTAIN, FOUNTAIN.r, '#9fc4ff');

  // Streets: sidewalks, then the roads on them.
  rect(c, { ...STREET, minX: -TOWN_EDGE, maxX: TOWN_EDGE }, MAP_COLORS.sidewalk);
  rect(c, { minX: -TOWN_EDGE, maxX: TOWN_EDGE, minZ: ROAD.minZ, maxZ: ROAD.maxZ }, MAP_COLORS.road);
  for (const street of SIDE_STREETS) rect(c, streetArea(street), MAP_COLORS.sidewalk);
  for (const street of SIDE_STREETS) rect(c, laneRoad(street), MAP_COLORS.road);
  // Center lines down every road.
  const mainZ = (ROAD.minZ + ROAD.maxZ) / 2;
  centerLine(c, { x: -TOWN_EDGE, z: mainZ }, { x: TOWN_EDGE, z: mainZ });
  for (const st of SIDE_STREETS)
    centerLine(
      c,
      st.along === 'z' ? { x: st.at, z: st.from } : { x: st.from, z: st.at },
      st.along === 'z' ? { x: st.at, z: st.to } : { x: st.to, z: st.at },
    );
  rect(c, VALET_LOT, MAP_COLORS.asphalt);

  // Buildings: the casino and its wings, the shops, the dealership, the houses.
  const pad = (r: Rect, by: number): Rect => ({
    minX: r.minX - by,
    maxX: r.maxX + by,
    minZ: r.minZ - by,
    maxZ: r.maxZ + by,
  });
  rect(c, pad(CASINO_FLOOR.bounds, 1), MAP_COLORS.casino, EDGE);
  for (const w of CASINO_FLOOR.wings ?? []) rect(c, pad(w.bounds, 1), '#53246f', EDGE);
  STOREFRONTS.forEach((shop, i) => {
    const { x } = storefrontAt(i);
    rect(
      c,
      {
        minX: x - STOREFRONT_WIDTH / 2 + 0.3,
        maxX: x + STOREFRONT_WIDTH / 2 - 0.3,
        minZ: STOREFRONT_Z,
        maxZ: STOREFRONT_Z + SHOP_DEPTH,
      },
      shop.color,
      EDGE,
    );
  });
  rect(
    c,
    {
      minX: DEALERSHIP.x - DEALERSHIP.width / 2,
      maxX: DEALERSHIP.x + DEALERSHIP.width / 2,
      minZ: DEALERSHIP.minZ,
      maxZ: DEALERSHIP.maxZ,
    },
    '#9fd8ff',
    EDGE,
  );
  rect(c, POST_OFFICE_YARD, MAP_COLORS.sidewalk);
  rect(c, POST_OFFICE_BAY, MAP_COLORS.sidewalk);
  rect(c, POST_OFFICE, '#b5523b', EDGE);
  for (const house of HOUSES) {
    // Wide along its street, deep away from it.
    const along = Math.abs(Math.sin(house.rotY)) > 0.5 ? 'z' : 'x';
    const [hw, hd] =
      along === 'x' ? [HOUSE_WIDTH / 2, HOUSE_DEPTH / 2] : [HOUSE_DEPTH / 2, HOUSE_WIDTH / 2];
    rect(
      c,
      { minX: house.x - hw, maxX: house.x + hw, minZ: house.z - hd, maxZ: house.z + hd },
      house.color,
      EDGE,
    );
    rect(
      c,
      {
        minX: house.x - hw * 0.55,
        maxX: house.x + hw * 0.55,
        minZ: house.z - hd * 0.55,
        maxZ: house.z + hd * 0.55,
      },
      house.roof,
    );
  }
  return canvas;
}

/** The names of the streets, and where to write them (along each street, in the middle). */
export function streetLabels(): Array<Point & { name: string; along: 'x' | 'z' }> {
  return [
    { name: 'MAIN ST', x: -70, z: (ROAD.minZ + ROAD.maxZ) / 2, along: 'x' as const },
    ...SIDE_STREETS.map((s) => {
      const mid = (s.from + s.to) / 2;
      return {
        name: s.name,
        along: s.along,
        ...(s.along === 'z' ? { x: s.at, z: mid } : { x: mid, z: s.at }),
      };
    }),
  ];
}
