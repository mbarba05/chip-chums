/**
 * The mod menu: shortcuts for testing the game, for the few accounts the server's told to
 * trust (MOD_ACCOUNTS). The server refuses these from everyone else.
 */
import { DOWNS_WINDOW } from './downs';
import {
  CASINO_FLOOR,
  JOB_BOARD,
  SLICK,
  MAIL_TRUCK_SPOT,
  MOD_SHOP_SPOT,
  PAINT_DESK,
  PARK_GATE,
  RANGE_GATE,
  type AreaLayout,
  type Rect,
} from './layout';
import { isWalkable } from './movement';
import { SPEEDWAY_GATE } from './speedway';

/** How many times faster you move with super speed on. */
export const MOD_SPEED = 2.5;
/** The most cash or chips the menu can hand you at once, and take you up to. */
export const MOD_MAX_GRANT = 1_000_000;
export const MOD_MAX_BALANCE = 100_000_000;

interface Place {
  name: string;
  x: number;
  z: number;
  level: number;
  /** Which way to face there. */
  rotY: number;
}

const station = (id: string, name: string): Place => {
  const s = CASINO_FLOOR.stations.find((p) => p.id === id)!;
  // Out in front of it, where a customer stands.
  const out = 1.5;
  return {
    name,
    x: s.x + Math.sin(s.rotY) * out,
    z: s.z + Math.cos(s.rotY) * out,
    level: s.level ?? 0,
    rotY: s.rotY + Math.PI, // facing the counter
  };
};
const middle = (name: string, r: Rect): Place => ({
  name,
  x: (r.minX + r.maxX) / 2,
  z: (r.minZ + r.maxZ) / 2,
  level: 0,
  rotY: 0,
});

/** Where the menu can take you ('home' and 'forsale' depend on the player: see the server). */
export const MOD_PLACES = {
  casino: { name: 'Casino doors', x: 0, z: 20, level: 0, rotY: Math.PI },
  cashier: station('cashier', 'Cashier'),
  bar: station('bar', 'Bar'),
  games: station('sportsbook', 'Games Floor'),
  dealership: station('dealership', 'Chip Motors'),
  modshop: { name: 'Chip Customs', x: MOD_SHOP_SPOT.x, z: 20, level: 0, rotY: Math.PI },
  salon: station('salon', 'Critter Cuts'),
  gym: station('gym', 'Gym'),
  mart: station('mart', 'Corner Mart'),
  tailor: station('tailor', 'Threads'),
  jobs: { name: 'Job board', x: JOB_BOARD.x, z: JOB_BOARD.z + 1, level: 0, rotY: Math.PI },
  post: {
    name: 'Post office',
    x: MAIL_TRUCK_SPOT.x - 4,
    z: MAIL_TRUCK_SPOT.z + 8,
    level: 0,
    rotY: Math.PI,
  },
  park: middle('Park', PARK_GATE),
  range: middle('Chip Range', RANGE_GATE),
  bank: station('bank', 'Acorn Bank'),
  slick: { name: 'Slick', x: SLICK.x, z: SLICK.z + 1.7, level: 0, rotY: Math.PI },
  paintball: {
    name: 'Splat Park',
    x: PAINT_DESK.x,
    z: PAINT_DESK.z + 1.5,
    level: 0,
    rotY: Math.PI,
  },
  downs: { name: 'Chip Downs', x: DOWNS_WINDOW.x, z: DOWNS_WINDOW.z, level: 0, rotY: Math.PI },
  speedway: middle('Speedway', SPEEDWAY_GATE),
} as const satisfies Record<string, Place>;

export type ModPlaceId = keyof typeof MOD_PLACES;
export const MOD_PLACE_IDS = Object.keys(MOD_PLACES) as [ModPlaceId, ...ModPlaceId[]];

/** The nearest spot to here you can stand on (within a few meters), if there is one. */
export function landing(
  area: AreaLayout,
  at: { x: number; z: number; level?: number },
): { x: number; z: number; level: number } | null {
  const level = at.level ?? 0;
  for (let r = 0; r <= 6; r += 0.5) {
    const around = r === 0 ? 1 : 16;
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2;
      const x = at.x + Math.sin(a) * r;
      const z = at.z + Math.cos(a) * r;
      if (isWalkable(area, x, z, level)) return { x, z, level };
    }
  }
  return null;
}
