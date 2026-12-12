/**
 * Areas are described as DATA, not code.
 *
 * The server uses a layout for spawn points, movement bounds and which game
 * tables exist; the client uses the same layout to place 3D models. Growing or
 * rearranging the casino (or adding a town later) means editing or adding a
 * layout, not rewriting either side.
 */
import type { GameKind, TableStakes } from '../protocol/messages';

export interface Circle {
  x: number;
  z: number;
  r: number;
}

export interface TableLayout {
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
export interface StationLayout {
  id: string;
  kind: 'cashier' | 'bar';
  name: string;
  x: number;
  z: number;
  /** Facing angle in radians (the counter's front faces +z when rotY = 0). */
  rotY: number;
  /** How close a player must be to use it. */
  interactRadius: number;
}

/** A seat that isn't at a game table: a bar stool or a lounge couch. Anyone can sit. */
export interface LoungeSeat {
  id: string;
  kind: 'stool' | 'couch';
  /** Where a seated critter sits, and which way it faces. */
  x: number;
  z: number;
  rotY: number;
  /** Height of the seat cushion. */
  height: number;
}

/** A wall-mounted TV. The screen faces (sin rotY, cos rotY). */
export interface TvLayout {
  id: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  /** Screen width (16:9). */
  width: number;
}

/** A standing spot for watching a TV (NPCs gather here). */
export interface WatchSpot {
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
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawn: { x: number; z: number; rotY: number };
  tables: TableLayout[];
  stations: StationLayout[];
  /** Solid objects players can't walk through (approximated as circles). */
  obstacles: Circle[];
  /** Bar stools and couches. */
  seats: LoungeSeat[];
  tvs: TvLayout[];
  watchSpots: WatchSpot[];
}

const BAR: StationLayout = {
  id: 'bar',
  kind: 'bar',
  name: 'Bar',
  x: -17.4,
  z: -8,
  rotY: Math.PI / 2,
  interactRadius: 3.4,
};

/** The lounge: two couches facing the TV on the back wall. */
const COUCHES = [-10.2, -6.8].map((x) => ({ x, z: -10.8 }));

export const CASINO_FLOOR: AreaLayout = {
  id: 'casino-floor',
  name: 'Casino Floor',
  bounds: { minX: -18, maxX: 18, minZ: -14, maxZ: 14 },
  spawn: { x: 0, z: 9, rotY: Math.PI },
  tables: [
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
      seats: 5,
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
      seats: 5,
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
      seats: 6,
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
  ],
  stations: [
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
  obstacles: [
    { x: -1.4, z: -7, r: 2.2 },
    { x: 1.4, z: -7, r: 2.2 },
    { x: -6.4, z: 6, r: 2.2 },
    { x: -3.6, z: 6, r: 2.2 },
    { x: -11, z: -2, r: 2.9 },
    { x: -12, z: 8, r: 2.9 },
    { x: 9.6, z: -2, r: 1.7 },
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
    // Lounge couches
    ...COUCHES.flatMap((c) => [
      { x: c.x - 0.55, z: c.z + 0.2, r: 0.75 },
      { x: c.x + 0.55, z: c.z + 0.2, r: 0.75 },
    ]),
  ],
  seats: [
    ...barStools(BAR),
    ...COUCHES.flatMap((c, i) =>
      [-0.6, 0.6].map((dx, j): LoungeSeat => ({
        id: `couch-${i + 1}-${j + 1}`,
        kind: 'couch',
        x: c.x + dx,
        z: c.z,
        rotY: Math.PI, // facing the TV on the back wall
        height: 0.5,
      })),
    ),
  ],
  tvs: [
    { id: 'tv-lounge', x: -8.5, y: 4.6, z: -14.62, rotY: 0, width: 5.2 },
    { id: 'tv-bar', x: -18.6, y: 6.1, z: -8, rotY: Math.PI / 2, width: 4 },
    { id: 'tv-right', x: 18.6, y: 4.6, z: -8, rotY: -Math.PI / 2, width: 4.6 },
  ],
  watchSpots: [
    // Behind the lounge couches
    ...[-11.6, -8.5, -5.4].map((x) => ({ tvId: 'tv-lounge', x, z: -9.1, rotY: Math.PI })),
    // In front of the right-hand TV
    ...[-9.8, -8.2, -6.6].map((z) => ({ tvId: 'tv-right', x: 15, z, rotY: Math.PI / 2 })),
    ...[-9, -7.2].map((z) => ({ tvId: 'tv-right', x: 13.4, z, rotY: Math.PI / 2 })),
  ],
};

/** Clamp a point into the area's walkable bounds. */
export function clampToBounds(area: AreaLayout, x: number, z: number): { x: number; z: number } {
  const { minX, maxX, minZ, maxZ } = area.bounds;
  return { x: Math.min(maxX, Math.max(minX, x)), z: Math.min(maxZ, Math.max(minZ, z)) };
}
