/**
 * Areas are described as DATA, not code.
 *
 * The server uses a layout for spawn points, movement bounds and which game
 * tables exist; the client uses the same layout to place 3D models. Growing or
 * rearranging the casino (or adding a town later) means editing or adding a
 * layout, not rewriting either side.
 */
import type { GameKind } from '../protocol/messages';

export interface Circle {
  x: number;
  z: number;
  r: number;
}

export interface TableLayout {
  id: string;
  game: GameKind;
  x: number;
  z: number;
  /** Facing angle in radians (players sit on the +z side when rotY = 0). */
  rotY: number;
  seats: number;
  /** How close a player must be to sit down. */
  interactRadius: number;
}

export interface AreaLayout {
  id: string;
  name: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawn: { x: number; z: number; rotY: number };
  tables: TableLayout[];
  /** Solid objects players can't walk through (approximated as circles). */
  obstacles: Circle[];
}

export const CASINO_FLOOR: AreaLayout = {
  id: 'casino-floor',
  name: 'Casino Floor',
  bounds: { minX: -18, maxX: 18, minZ: -14, maxZ: 14 },
  spawn: { x: 0, z: 9, rotY: Math.PI },
  tables: [
    { id: 'poker-1', game: 'holdem', x: 0, z: -7, rotY: 0, seats: 6, interactRadius: 4.6 },
    { id: 'blackjack-1', game: 'blackjack', x: -11, z: -2, rotY: 0, seats: 5, interactRadius: 4.2 },
    { id: 'roulette-1', game: 'roulette', x: 11, z: -2, rotY: 0, seats: 6, interactRadius: 4.2 },
    {
      id: 'slots-1',
      game: 'slots',
      x: 17.6,
      z: 4.5,
      rotY: -Math.PI / 2,
      seats: 1,
      interactRadius: 2,
    },
    {
      id: 'slots-2',
      game: 'slots',
      x: 17.6,
      z: 6.5,
      rotY: -Math.PI / 2,
      seats: 1,
      interactRadius: 2,
    },
    {
      id: 'slots-3',
      game: 'slots',
      x: 17.6,
      z: 8.5,
      rotY: -Math.PI / 2,
      seats: 1,
      interactRadius: 2,
    },
    {
      id: 'slots-4',
      game: 'slots',
      x: 17.6,
      z: 10.5,
      rotY: -Math.PI / 2,
      seats: 1,
      interactRadius: 2,
    },
  ],
  obstacles: [
    { x: -1.4, z: -7, r: 2.2 },
    { x: 1.4, z: -7, r: 2.2 },
    { x: -11, z: -2, r: 2.9 },
    { x: 9.6, z: -2, r: 1.7 },
    { x: 12.4, z: -2, r: 1.7 },
    { x: 17.6, z: 4.5, r: 1 },
    { x: 17.6, z: 6.5, r: 1 },
    { x: 17.6, z: 8.5, r: 1 },
    { x: 17.6, z: 10.5, r: 1 },
  ],
};

/** Clamp a point into the area's walkable bounds. */
export function clampToBounds(area: AreaLayout, x: number, z: number): { x: number; z: number } {
  const { minX, maxX, minZ, maxZ } = area.bounds;
  return { x: Math.min(maxX, Math.max(minX, x)), z: Math.min(maxZ, Math.max(minZ, z)) };
}
