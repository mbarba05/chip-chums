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

export interface AreaLayout {
  id: string;
  name: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawn: { x: number; z: number; rotY: number };
  tables: TableLayout[];
  stations: StationLayout[];
  /** Solid objects players can't walk through (approximated as circles). */
  obstacles: Circle[];
}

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
    {
      id: 'bar',
      kind: 'bar',
      name: 'Bar',
      x: -17.4,
      z: -8,
      rotY: Math.PI / 2,
      interactRadius: 3.4,
    },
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
  ],
};

/** Clamp a point into the area's walkable bounds. */
export function clampToBounds(area: AreaLayout, x: number, z: number): { x: number; z: number } {
  const { minX, maxX, minZ, maxZ } = area.bounds;
  return { x: Math.min(maxX, Math.max(minX, x)), z: Math.min(maxZ, Math.max(minZ, z)) };
}
