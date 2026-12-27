/**
 * Missions: shady work for Slick, a raccoon who hangs about at the quiet end of Oak Street.
 * Steal a car to order, run parcels against the clock, teach somebody a lesson, smuggle cheese
 * across town to a boat, or crack the vault at the Acorn Bank and get away with it. One at a time, and not while you're on a shift
 * at a proper job. Get busted (or flattened) and you've blown it. The server keeps track of it
 * all (its missions.ts); your side shows you where to go.
 */
import type { CarModelId } from './cars';
import {
  AIRPORT_STREET,
  BANK,
  BANK_VAULT,
  DEALERSHIP,
  FREIGHT_AISLES,
  OAK_STREET,
  PARK_GATE,
  POST_OFFICE,
  ROAD,
  SLICK,
  VALET_LOT,
} from './layout';

export const MISSION_IDS = ['wheels', 'parcels', 'lesson', 'smuggle', 'bank'] as const;
export type MissionId = (typeof MISSION_IDS)[number];

export interface MissionInfo {
  name: string;
  emoji: string;
  /** What Slick wants, in his words. */
  blurb: string;
  /** What it pays (for the bank: each bag). */
  pay: number;
  payLine: string;
  /** Before he'll give you the same one again (ms). */
  restMs: number;
}

/** Bags of money in the vault. */
export const VAULT_BAGS = 5;

export const MISSIONS: Record<MissionId, MissionInfo> = {
  wheels: {
    name: 'Made to Order',
    emoji: '🚗',
    blurb: 'A client wants a particular car. Find one, take it, and bring it here without a tail.',
    pay: 250,
    payLine: '250 cash',
    restMs: 5 * 60_000,
  },
  parcels: {
    name: 'No Questions',
    emoji: '📦',
    blurb: 'Five parcels, five doorsteps, and a clock. You’ll want a car. Don’t look inside.',
    pay: 220,
    payLine: '220 cash',
    restMs: 5 * 60_000,
  },
  lesson: {
    name: 'A Quiet Word',
    emoji: '🥊',
    blurb: 'Somebody owes me. Find them, knock them flat, then come back and tell me about it.',
    pay: 200,
    payLine: '200 cash',
    restMs: 5 * 60_000,
  },
  smuggle: {
    name: 'Hot Cheese',
    emoji: '🧀',
    blurb:
      'A crate of untaxed cheese, at Chip Freight. Get it to my cousin’s boat before it sails. Every bump bruises it.',
    pay: 700,
    payLine: 'Up to 700 cash, less for every bump',
    restMs: 8 * 60_000,
  },
  bank: {
    name: 'The Acorn Job',
    emoji: '🏦',
    blurb:
      'Crack the vault at the Acorn Bank, grab what you can carry, shake off the police, and bring it to me.',
    pay: 300,
    payLine: `300 cash a bag, up to ${VAULT_BAGS} bags`,
    restMs: 20 * 60_000,
  },
};

/** This near Slick (m), you can talk to him; and this near he'll take what you've brought. */
export const SLICK_TALK = 2.6;
export const SLICK_REACH = 6;
/** Where he wants cars left: the curb in front of him. */
export const CAR_DROP = {
  x: SLICK.x,
  z: OAK_STREET.at - (ROAD.maxZ - ROAD.minZ) / 2 + 1.4,
  reach: 4.5,
};

/** Doorsteps the parcels go to: this near (m), on foot or out of the window. */
export const PARCEL_REACH = 5;
export const PARCEL_STOPS = [
  { name: 'Chip Motors', x: DEALERSHIP.x, z: 19 },
  { name: 'the park gate', x: (PARK_GATE.minX + PARK_GATE.maxX) / 2, z: 40 },
  { name: 'the post office', x: POST_OFFICE.minX + 4, z: 101.5 },
  { name: 'the valet lot', x: (VALET_LOT.minX + VALET_LOT.maxX) / 2, z: 20 },
  { name: 'the speedway gate', x: 44, z: 102.5 },
  { name: 'Threads', x: 36, z: 39 },
  { name: 'Birch Lane', x: 16.5, z: 200 },
  { name: 'Elm Street', x: -105, z: 162 },
  { name: 'Airport Road', x: AIRPORT_STREET.at + 8.5, z: 328 },
] as const;
export const PARCELS = 5;

/** How long you get to go from place to place (ms): a brisk drive along the streets, and a bit. */
export const parcelTime = (from: { x: number; z: number }, to: { x: number; z: number }): number =>
  Math.round(12_000 + ((Math.abs(to.x - from.x) + Math.abs(to.z - from.z)) / 9) * 1000);
/** Finding something to drive comes first (ms). */
export const PARCEL_HEAD_START = 30_000;
/** Somebody talks after this many: the police come looking. */
export const PARCEL_TIP_OFF = 2;

/** The crate's in one of these places, beside the stacks at Chip Freight. */
export const CRATE_SPOTS: Array<{ x: number; z: number }> = [0, 1, 2, 3].flatMap((i) =>
  [5, 6, 7].map((row) => ({
    x: (FREIGHT_AISLES[i]!.maxX + FREIGHT_AISLES[i + 1]!.minX) / 2,
    z: (FREIGHT_AISLES[row]!.minZ + FREIGHT_AISLES[row]!.maxZ) / 2,
  })),
);
/** Stopped this near it (m), it's on your roof after this long (ms). */
export const CRATE_REACH = 5;
export const CRATE_LOAD_MS = 2500;
/** The night watchman's on the phone this long after that (ms). */
export const CRATE_CALL_MS = 9000;
/** Where the boat might be waiting: on the sand, this near (m), at any speed you like. */
export const BOAT_REACH = 6;
export const BOAT_SPOTS = [
  { x: -337, z: 36 },
  { x: -337, z: 214 },
  { x: -337, z: 294 },
] as const;
/** The boat waits this much longer than a brisk drive takes (ms). */
export const BOAT_WAITS_MS = 15_000;
/** What a knock takes off the cheese (`hard` 0 to 1), and what it's worth at the very worst. */
export const cheeseBruise = (hard: number): number => Math.round((30 + 70 * hard) / 5) * 5;
export const CHEESE_LEAST = 250;

/** Cracking the vault: no quicker than this, and no longer (ms). */
export const VAULT_CRACK_MS = { min: 3000, max: 50_000 };
/** The teller's on the phone to the police this long after it opens (ms): be gone by then. */
export const VAULT_CALL_MS = 20_000;
/** Filling a bag takes this long (ms). */
export const VAULT_BAG_MS = 1800;
/** It locks itself again this long after it's opened (ms), and can't be tried again for a while. */
export const VAULT_OPEN_MS = 40_000;
export const VAULT_REST_MS = 3 * 60_000;
/** This near the front of it (m). */
export const VAULT_REACH = 1.9;

export type MissionStep =
  /** Find the car that's wanted; bring it in. */
  | 'steal'
  | 'deliver'
  /** To the next doorstep. */
  | 'drop'
  /** Find who it is, and flatten them. */
  | 'find'
  /** Bring a car to the crate; get it to the boat; get back in the car that it's on. */
  | 'load'
  | 'run'
  | 'return'
  /** To the vault; crack it; fill the bags. */
  | 'vault'
  | 'crack'
  | 'grab'
  /** Back to Slick. */
  | 'back';

export interface MissionView {
  id: MissionId;
  step: MissionStep;
  /** Where to go, if it's somewhere that stays put. */
  at?: { x: number; z: number };
  /** The car that's wanted. */
  model?: CarModelId;
  /** One of the townsfolk (your side knows where they are). */
  townie?: { id: string; name: string };
  /** Parcels left, counting this one, and where this one goes. */
  left?: number;
  place?: string;
  /** The server's clock when time's up. */
  endsAt?: number;
  bags?: number;
  /** The server's clock when the crate will be on. */
  loadAt?: number;
  /** What the cheese is still worth. */
  worth?: number;
  /** The server's clock when the police will hear about it. */
  callAt?: number;
}

/** The vault, as everybody sees it: open or shut, how many bags are left in it. */
export interface VaultView {
  open: boolean;
  bags: number;
}

/** What's saved: how many times you've pulled each one off, and when you can do it again. */
export interface MissionRecord {
  won: Partial<Record<MissionId, number>>;
  restUntil: Partial<Record<MissionId, number>>;
}

/** Are they in the bank? */
export const inBank = (p: { x: number; z: number }): boolean =>
  p.x > BANK.room.minX && p.x < BANK.room.maxX && p.z > BANK.room.minZ && p.z < BANK.room.maxZ;
export const atVault = (p: { x: number; z: number }): boolean =>
  Math.hypot(p.x - BANK_VAULT.spot.x, p.z - BANK_VAULT.spot.z) <= VAULT_REACH;
