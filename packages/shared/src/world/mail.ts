/**
 * The mail carrier job: a round of letters for houses round town. Each letter
 * goes in the mailbox at the end of its house's path (walk up to it and press
 * E), in any order. Every letter pays a flat fee; finish the round within par
 * and there's a bonus on top, a coin less for every couple of seconds over.
 * Par is how long the round's mailboxes take to reach at a jog, nearest first,
 * counting the way along the streets (round the block, not as the crow flies),
 * so a round on one street is quick and one across town gets longer. The next
 * round starts from the last mailbox.
 */
import {
  BIRCH_STREET,
  CEDAR_STREET,
  ELM_STREET,
  HOUSE_DEPTH,
  HOUSES,
  MAPLE_STREET,
  OAK_STREET,
  type House,
  LANE_ROAD,
  LANE_SIDEWALK,
  SIDE_STREETS,
} from './layout';

interface Point {
  x: number;
  z: number;
}

/** A house's mailbox: on a post just inside the yard, beside the path. */
export interface Mailbox extends Point {
  houseId: string;
  /** "7 Oak St": the house's number (above its door) and its street. */
  address: string;
}

const STREET_NAMES: Record<string, string> = {
  [MAPLE_STREET.id]: 'Maple Ln',
  [OAK_STREET.id]: 'Oak St',
  [BIRCH_STREET.id]: 'Birch Ln',
  [ELM_STREET.id]: 'Elm St',
  [CEDAR_STREET.id]: 'Cedar Ln',
  willow: 'Willow Ln',
  pine: 'Pine Ln',
  ash: 'Ash St',
  sunset: 'Sunset Blvd',
  juniper: 'Juniper Ln',
  spruce: 'Spruce Ln',
};

/**
 * Where a house's mailbox stands, in the world. The house is drawn facing local +x, turned
 * by rotY − π/2; the box is by the porch, on the other side of the path from the garage, so
 * the rest of the yard is open (see town.ts).
 */
export function mailboxOf(house: House): Mailbox {
  const a = house.rotY - Math.PI / 2;
  const lx = HOUSE_DEPTH / 2 + 1.3;
  const { door } = house.garage;
  const lz = -2 * Math.sign((door.x - house.x) * Math.sin(a) + (door.z - house.z) * Math.cos(a));
  return {
    houseId: house.id,
    address: `${house.id.replace('house-', '')} ${STREET_NAMES[house.street] ?? house.street}`,
    x: house.x + lx * Math.cos(a) + lz * Math.sin(a),
    z: house.z - lx * Math.sin(a) + lz * Math.cos(a),
  };
}

export const MAILBOXES: Mailbox[] = HOUSES.map(mailboxOf);
export const mailboxFor = (houseId: string) => MAILBOXES.find((m) => m.houseId === houseId);

/** How close to a mailbox you have to be to post a letter (meters). */
export const MAILBOX_REACH = 2.6;
/**
 * From the mail truck: the furthest its middle can be from a mailbox and still toss the letter
 * (an upper bound; see canTossMail for the real rule).
 */
export const MAIL_TRUCK_REACH = LANE_ROAD / 2 + LANE_SIDEWALK + 3.5;
/** From the curb: how far out into the road the truck's middle may be to toss a letter. */
export const MAIL_CURB_LANE = 3.4;
/** Along the street: how far past the house's mailbox the truck may be. */
export const MAIL_TOSS_ALONG = 5;

/**
 * Can you toss the letter for this house from a truck here? Only pulled up to the curb on
 * the house's side, next to it: not from the middle of the street or the far lane. (Up on
 * the sidewalk counts too, but you needn't be.)
 */
export function canTossMail(houseId: string, truck: { x: number; z: number }): boolean {
  const house = HOUSES.find((h) => h.id === houseId);
  const box = mailboxFor(houseId);
  const street = house && SIDE_STREETS.find((s) => s.id === house.street);
  if (!house || !box || !street) return false;
  const ax = street.along === 'z' ? 'x' : 'z';
  const al = street.along === 'z' ? 'z' : 'x';
  const side = Math.sign(house[ax] - street.at);
  // How far from the middle of the road toward the house's curb.
  const toward = (truck[ax] - street.at) * side;
  return (
    toward >= LANE_ROAD / 2 - MAIL_CURB_LANE &&
    toward <= LANE_ROAD / 2 + LANE_SIDEWALK &&
    Math.abs(truck[al] - box[al]) <= MAIL_TOSS_ALONG
  );
}
/** Letters in a round. */
export const MAIL_ROUND = 4;
/** What each letter pays. */
export const MAIL_FEE = 8;
/** The most a round's bonus can be. */
export const MAIL_MAX_BONUS = 30;
/** Par's pace (m/s): the mail truck's, with stops and corners (on foot you'll be late). */
const PAR_SPEED = 6;
/** Par's head start (ms): walking out to the truck, and the odd wrong turn. */
const PAR_SLACK_MS = 25_000;
/** Each this long over par knocks a coin off the bonus (ms). */
const BONUS_STEP_MS = 2000;

/** How far apart two places are along the streets, which run north–south and east–west. */
const blocks = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

/** The distance round a set of stops from `from`, always to the nearest one left. */
export function roundLength(from: Point, stops: Point[]): number {
  let at = from;
  let total = 0;
  const left = [...stops];
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++)
      if (blocks(left[i]!, at) < blocks(left[best]!, at)) best = i;
    const next = left.splice(best, 1)[0]!;
    total += blocks(next, at);
    at = next;
  }
  return total;
}

/** How long a round should take from `from` (ms). */
export function mailPar(from: Point, stops: Point[]): number {
  return Math.round((roundLength(from, stops) / PAR_SPEED) * 1000 + PAR_SLACK_MS);
}

/** The bonus for a round done in `tookMs`: full within par, then a coin less every couple of seconds. */
export function mailBonus(tookMs: number, parMs: number): number {
  const late = Math.max(0, Math.ceil((tookMs - parMs) / BONUS_STEP_MS));
  return Math.max(0, MAIL_MAX_BONUS - late);
}

/**
 * A new round: `count` different houses, picked with `pick(n)` (a random 0…n−1). Not the
 * house you're standing at, and mostly on one or two streets: the first letter picks a
 * street, and each other letter is as likely to be on it as anywhere.
 */
export function pickRound(pick: (n: number) => number, count = MAIL_ROUND, not?: string): string[] {
  const pool = HOUSES.filter((h) => h.id !== not);
  const first = pool[pick(pool.length)]!;
  const out = [first];
  while (out.length < Math.min(count, pool.length)) {
    const left = pool.filter((h) => !out.includes(h));
    const sameStreet = left.filter((h) => h.street === first.street);
    const from = sameStreet.length && pick(2) === 0 ? sameStreet : left;
    out.push(from[pick(from.length)]!);
  }
  return out.map((h) => h.id);
}

/** Your round, as the server tells you. */
export interface MailRoundView {
  /** The houses still to post a letter to. */
  left: string[];
  total: number;
  /** Par for the round, and how long you've been on it (when this was sent), in ms. */
  parMs: number;
  elapsedMs: number;
}
