/**
 * Craps: one shooter rolls two dice for the whole table.
 *
 * The round has two stages. On the come-out roll (no point yet) a 7 or 11
 * wins the pass line and 2, 3 or 12 ("craps") loses it; any other total
 * becomes the point. Then the shooter keeps rolling: the point again wins the
 * pass line, a 7 loses it ("seven out") and the dice move to the next player.
 *
 * Bets:
 * - pass / don't pass: with or against the shooter. Don't pass pushes on 12.
 * - come / don't come: the same, but starting on the next roll, with their
 *   own point (only while the table has a point).
 * - odds: extra behind your pass or don't pass bet once there's a point, up
 *   to 3 times it, paid at true odds (no house edge).
 * - field: one roll. Wins on 2, 3, 4, 9, 10, 11, 12 (2 pays double, 12 triple).
 * - place: a number (4, 5, 6, 8, 9, 10) before a 7. 6 and 8 pay 7:6, 5 and 9
 *   pay 7:5, 4 and 10 pay 9:5. Off (neither wins nor loses) on come-out rolls.
 * - hardways: 4, 6, 8 or 10 rolled as a pair before a 7 or the "easy" way.
 *   Hard 6 and 8 pay 9:1, hard 4 and 10 pay 7:1. Off on come-out rolls.
 * - one-roll bets ("props"): any 7 (4:1), any craps (7:1), 2 and 12 (30:1),
 *   3 and 11 (15:1); horn is a quarter on each of 2, 3, 11 and 12; C&E is half
 *   on any craps and half on 11.
 *
 * Pure functions: `rollDice` draws two dice from a seeded Rng, and
 * `resolveRoll` settles every bet on the table against a roll. Winnings are
 * whole chips: odds payouts round down (bet odds in multiples of 5 to get
 * every chip).
 */
import type { Rng } from '../core/rng';

export const POINTS = [4, 5, 6, 8, 9, 10] as const;
export type Point = (typeof POINTS)[number];

/** Odds bets may be at most this many times the line bet they back. */
export const MAX_ODDS = 3;

export type LineBet = 'pass' | 'dontPass';

export const HARDWAYS = [4, 6, 8, 10] as const;
export type Hardway = (typeof HARDWAYS)[number];

export const PROPS = ['any7', 'anyCraps', 'two', 'three', 'yo', 'twelve', 'horn', 'ce'] as const;
export type Prop = (typeof PROPS)[number];

/** A bet as a player places it. */
export type CrapsBet =
  | { type: 'pass' | 'dontPass' | 'come' | 'dontCome' | 'field'; amount: number }
  | { type: 'odds'; on: LineBet; amount: number }
  | { type: 'place'; number: Point; amount: number }
  | { type: 'hard'; number: Hardway; amount: number }
  | { type: 'prop'; prop: Prop; amount: number };

/** A bet on the table. Come and don't come bets get their own point once it's set. */
export type TableBet = CrapsBet & { point?: Point };

export type Dice = [number, number];

export function isPoint(n: number): n is Point {
  return (POINTS as readonly number[]).includes(n);
}

export function rollDice(rng: Rng): Dice {
  return [rng.int(6) + 1, rng.int(6) + 1];
}

/** Profit on a winning odds bet: true odds, so the bet is exactly fair. */
export function oddsProfit(on: LineBet, point: Point, amount: number): number {
  const [num, den] =
    point === 4 || point === 10 ? [2, 1] : point === 5 || point === 9 ? [3, 2] : [6, 5];
  // Taking odds (pass) pays num:den; laying odds (don't pass) pays den:num.
  return on === 'pass' ? Math.floor((amount * num) / den) : Math.floor((amount * den) / num);
}

/** Profit on a winning place bet (whole chips: bet 6s on 6 and 8, 5s on the rest). */
export function placeProfit(number: Point, amount: number): number {
  const [num, den] =
    number === 6 || number === 8 ? [7, 6] : number === 5 || number === 9 ? [7, 5] : [9, 5];
  return Math.floor((amount * num) / den);
}

/** Profit multiple on a winning hardway. */
export function hardMultiple(number: Hardway): number {
  return number === 6 || number === 8 ? 9 : 7;
}

/** Profit multiple of a single-number or any-7/any-craps prop when it hits. */
const PROP_PAYS: Record<
  'any7' | 'anyCraps' | 'two' | 'three' | 'yo' | 'twelve',
  { wins: number[]; pays: number }
> = {
  any7: { wins: [7], pays: 4 },
  anyCraps: { wins: [2, 3, 12], pays: 7 },
  two: { wins: [2], pays: 30 },
  three: { wins: [3], pays: 15 },
  yo: { wins: [11], pays: 15 },
  twelve: { wins: [12], pays: 30 },
};

/** Chips returned by a prop bet on a total (0 when it loses). Props are one roll. */
export function propReturn(prop: Prop, amount: number, total: number): number {
  if (prop === 'horn') {
    // Four equal parts on 2, 3, 11 and 12: the hit part is paid, the other three lose.
    const part = amount / 4;
    const hit = ({ 2: 'two', 3: 'three', 11: 'yo', 12: 'twelve' } as const)[
      total as 2 | 3 | 11 | 12
    ];
    return hit ? part + part * PROP_PAYS[hit].pays : 0;
  }
  if (prop === 'ce') {
    // Half on any craps (7:1), half on 11 (15:1).
    const half = amount / 2;
    if (total === 11) return half + half * 15;
    return [2, 3, 12].includes(total) ? half + half * 7 : 0;
  }
  const p = PROP_PAYS[prop];
  return p.wins.includes(total) ? amount + amount * p.pays : 0;
}

/** Profit multiple on a winning field bet. */
export function fieldMultiple(total: number): number {
  return total === 2 ? 2 : total === 12 ? 3 : 1;
}

const sum = (bets: readonly TableBet[], type: TableBet['type'], on?: LineBet) =>
  bets
    .filter((b) => b.type === type && (on === undefined || (b.type === 'odds' && b.on === on)))
    .reduce((s, b) => s + b.amount, 0);

/**
 * Why a bet can't go on the table right now, or null if it can. `mine` is
 * what this player already has on the table.
 */
export function placementError(
  bet: CrapsBet,
  point: Point | null,
  mine: readonly TableBet[],
): string | null {
  if (!Number.isInteger(bet.amount) || bet.amount <= 0)
    return 'Bet amount must be a positive whole number';
  switch (bet.type) {
    case 'pass':
    case 'dontPass':
      return point === null ? null : 'Line bets go down before the come-out roll';
    case 'come':
    case 'dontCome':
      return point !== null ? null : 'Come bets need a point: use the pass line on a come-out';
    case 'field':
    case 'place':
    case 'hard':
      return null;
    case 'prop':
      if (bet.prop === 'horn' && bet.amount % 4)
        return 'A horn bet is split four ways: bet a multiple of 4';
      if (bet.prop === 'ce' && bet.amount % 2) return 'C&E is split two ways: bet an even amount';
      return null;
    case 'odds': {
      if (point === null) return 'Odds go behind a line bet once there’s a point';
      const line = sum(mine, bet.on);
      if (line === 0)
        return `Put a ${bet.on === 'pass' ? 'pass line' : 'don’t pass'} bet down first`;
      if (sum(mine, 'odds', bet.on) + bet.amount > line * MAX_ODDS)
        return `Odds can be at most ${MAX_ODDS}× your line bet`;
      return null;
    }
  }
}

export type BetResult = 'win' | 'lose' | 'push' | 'stay';

export interface BetOutcome {
  bet: TableBet;
  result: BetResult;
  /** Chips handed back: stake plus winnings, the stake on a push, else 0. */
  returned: number;
}

export interface RollResult {
  outcomes: BetOutcome[];
  /** Bets still on the table after the roll (come bets may have moved to a point). */
  remaining: TableBet[];
  /** The table's point after the roll. */
  point: Point | null;
  /** The point was on and a 7 came: the dice move to the next shooter. */
  sevenOut: boolean;
}

/** Settle one bet against a roll, given the table's point before it. */
function settle(bet: TableBet, point: Point | null, dice: Dice): BetOutcome {
  const total = dice[0] + dice[1];
  const win = (profit: number): BetOutcome => ({
    bet,
    result: 'win',
    returned: bet.amount + profit,
  });
  const lose: BetOutcome = { bet, result: 'lose', returned: 0 };
  const push: BetOutcome = { bet, result: 'push', returned: bet.amount };
  const stay = (moved: TableBet = bet): BetOutcome => ({ bet: moved, result: 'stay', returned: 0 });

  switch (bet.type) {
    case 'field':
      return [2, 3, 4, 9, 10, 11, 12].includes(total)
        ? win(bet.amount * fieldMultiple(total))
        : lose;
    case 'pass':
    case 'come': {
      // Pass uses the table's point; come uses its own (none yet = its come-out roll).
      const p = bet.type === 'pass' ? point : (bet.point ?? null);
      if (p === null) {
        if (total === 7 || total === 11) return win(bet.amount);
        if (total === 2 || total === 3 || total === 12) return lose;
        return bet.type === 'come' && isPoint(total) ? stay({ ...bet, point: total }) : stay();
      }
      if (total === p) return win(bet.amount);
      return total === 7 ? lose : stay();
    }
    case 'dontPass':
    case 'dontCome': {
      const p = bet.type === 'dontPass' ? point : (bet.point ?? null);
      if (p === null) {
        if (total === 2 || total === 3) return win(bet.amount);
        if (total === 12) return push;
        if (total === 7 || total === 11) return lose;
        return bet.type === 'dontCome' && isPoint(total) ? stay({ ...bet, point: total }) : stay();
      }
      if (total === 7) return win(bet.amount);
      return total === p ? lose : stay();
    }
    case 'place':
      // Off on the come-out roll.
      if (point === null) return stay();
      if (total === bet.number) return win(placeProfit(bet.number, bet.amount));
      return total === 7 ? lose : stay();
    case 'hard': {
      if (point === null) return stay();
      if (total === 7) return lose;
      if (total !== bet.number) return stay();
      return dice[0] === dice[1] ? win(bet.amount * hardMultiple(bet.number)) : lose;
    }
    case 'prop': {
      const back = propReturn(bet.prop, bet.amount, total);
      return back > 0 ? { bet, result: 'win', returned: back } : lose;
    }
    case 'odds': {
      if (point === null) return push; // can't happen (odds need a point), but never keep chips
      if (bet.on === 'pass') {
        if (total === point) return win(oddsProfit('pass', point, bet.amount));
        return total === 7 ? lose : stay();
      }
      if (total === 7) return win(oddsProfit('dontPass', point, bet.amount));
      return total === point ? lose : stay();
    }
  }
}

/** Settle every bet on the table against a roll. */
export function resolveRoll(
  bets: readonly TableBet[],
  point: Point | null,
  dice: Dice,
): RollResult {
  const total = dice[0] + dice[1];
  const outcomes = bets.map((b) => settle(b, point, dice));
  let next: Point | null = point;
  if (point === null) next = isPoint(total) ? total : null;
  else if (total === point || total === 7) next = null;
  return {
    outcomes,
    remaining: outcomes.filter((o) => o.result === 'stay').map((o) => o.bet),
    point: next,
    sevenOut: point !== null && total === 7,
  };
}

/** What the stickman calls out for a roll (the table's point before it). */
export function callRoll(dice: Dice, point: Point | null): string {
  const total = dice[0] + dice[1];
  if (point !== null) {
    if (total === 7) return 'Seven out!';
    if (total === point) return `${total}, winner! The point is made!`;
  } else {
    if (total === 7) return 'Seven, winner on the come-out!';
    if (total === 11) return 'Yo-leven! Winner!';
    if (total === 2) return 'Snake eyes! Craps!';
    if (total === 3) return 'Ace-deuce, craps!';
    if (total === 12) return 'Boxcars! Craps!';
    if (isPoint(total)) return `The point is ${total}!`;
  }
  if (dice[0] === dice[1]) return `${total} the hard way!`;
  return `${total}!`;
}

/** A key naming the spot a bet sits on: same key, same spot (come bets on a point get their own). */
export function spotOf(b: TableBet): string {
  switch (b.type) {
    case 'odds':
      return `odds-${b.on}`;
    case 'place':
    case 'hard':
      return `${b.type}${b.number}`;
    case 'prop':
      return b.prop;
    default:
      return b.point ? `${b.type}${b.point}` : b.type;
  }
}
