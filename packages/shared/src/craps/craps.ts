/**
 * Craps: one shooter rolls two dice for the whole table.
 *
 * The round has two stages. On the come-out roll (no point yet) a 7 or 11
 * wins the pass line and 2, 3 or 12 ("craps") loses it; any other total
 * becomes the point. Then the shooter keeps rolling: the point again wins the
 * pass line, a 7 loses it ("seven out") and the dice move to the next player.
 *
 * The bets of a real table:
 * - pass / don't pass: with or against the shooter. Don't pass pushes on 12.
 * - come / don't come: the same, but starting on the next roll, with their
 *   own point (only while the table has a point).
 * - odds: behind a pass, don't pass, come or don't come bet once it has a
 *   point, paid at true odds (no house edge). "3-4-5x": taking odds up to 3×
 *   the bet on 4 and 10, 4× on 5 and 9, 5× on 6 and 8; laying odds up to a
 *   win of 6× the bet.
 * - field: one roll. Wins on 2, 3, 4, 9, 10, 11, 12 (2 pays double, 12 triple).
 * - place: a number before a 7. 6 and 8 pay 7:6, 5 and 9 pay 7:5, 4 and 10
 *   pay 9:5.
 * - buy: like place but at true odds (2:1, 3:2, 6:5), less a 5% commission
 *   on the bet, taken when it wins.
 * - lay: a 7 before the number, at true odds (1:2, 2:3, 5:6), less 5% of
 *   the win.
 * - big 6 / big 8: the number before a 7, even money.
 * - hardways: 4, 6, 8 or 10 rolled as a pair before a 7 or the "easy" way.
 *   Hard 6 and 8 pay 9:1, hard 4 and 10 pay 7:1.
 * - one-roll bets: any 7 (4:1), any craps (7:1), 2 and 12 (30:1), 3 and 11
 *   (15:1); horn is a quarter on each of 2, 3, 11 and 12; C&E is half on any
 *   craps and half on 11; a hop bet picks the exact dice (a pair pays 30:1,
 *   two different dice 15:1).
 *
 * Like a casino, a winning place, buy, lay, big 6/8 or hardway bet is paid
 * its winnings and stays up for the next roll (the stake isn't handed back
 * until you take the bet down or it loses). One-roll bets (field, any craps,
 * horn, hops…) are settled every roll either way.
 *
 * Like a casino, place, buy and hardway bets (and odds on come bets) are
 * "off" on come-out rolls unless the player says they're working. Bets can
 * be taken down, except a pass or come bet once it has a point.
 *
 * Pure functions: `rollDice` draws two dice from a seeded Rng, and
 * `resolveRoll` settles every bet on the table against a roll. Winnings are
 * whole chips, rounded down.
 */
import type { Rng } from '../core/rng';

export const POINTS = [4, 5, 6, 8, 9, 10] as const;
export type Point = (typeof POINTS)[number];

export type LineBet = 'pass' | 'dontPass';
/** What an odds bet sits behind. */
export type OddsOn = LineBet | 'come' | 'dontCome';

export const HARDWAYS = [4, 6, 8, 10] as const;
export type Hardway = (typeof HARDWAYS)[number];

export const PROPS = ['any7', 'anyCraps', 'two', 'three', 'yo', 'twelve', 'horn', 'ce'] as const;
export type Prop = (typeof PROPS)[number];

/** Commission on buy and lay bets. */
export const VIG = 0.05;
/** Laying odds may win at most this many times the bet they back. */
export const MAX_LAY_WIN = 6;

/** A bet as a player places it. */
export type CrapsBet =
  | { type: 'pass' | 'dontPass' | 'come' | 'dontCome' | 'field'; amount: number }
  /** `point`: for odds on a come or don't come bet, the number that bet is on. */
  | { type: 'odds'; on: OddsOn; point?: Point; amount: number }
  | { type: 'place' | 'buy' | 'lay'; number: Point; amount: number }
  | { type: 'big'; number: 6 | 8; amount: number }
  | { type: 'hard'; number: Hardway; amount: number }
  | { type: 'prop'; prop: Prop; amount: number }
  /** The two dice, lowest first. */
  | { type: 'hop'; dice: [number, number]; amount: number };

/** A bet on the table. Come and don't come bets get their own point once it's set. */
export type TableBet = CrapsBet & { point?: Point };

export type Dice = [number, number];

export function isPoint(n: number): n is Point {
  return (POINTS as readonly number[]).includes(n);
}

export function rollDice(rng: Rng): Dice {
  return [rng.int(6) + 1, rng.int(6) + 1];
}

/** The true odds against a number, as num:den (4 is 2:1 against a 7). */
export function trueOdds(n: Point): [number, number] {
  return n === 4 || n === 10 ? [2, 1] : n === 5 || n === 9 ? [3, 2] : [6, 5];
}

const taking = (on: OddsOn) => on === 'pass' || on === 'come';

/** Profit on a winning odds bet: true odds, so the bet is exactly fair. */
export function oddsProfit(on: OddsOn, point: Point, amount: number): number {
  const [num, den] = trueOdds(point);
  // Taking odds pays num:den; laying odds pays den:num.
  return taking(on) ? Math.floor((amount * num) / den) : Math.floor((amount * den) / num);
}

/** "3-4-5x": the most odds a bet of `line` chips can take or lay on a point. */
export function maxOdds(on: OddsOn, point: Point, line: number): number {
  if (taking(on))
    return line * (point === 4 || point === 10 ? 3 : point === 5 || point === 9 ? 4 : 5);
  // Laying: up to a win of 6× the bet.
  const [num, den] = trueOdds(point);
  return Math.floor((line * MAX_LAY_WIN * num) / den);
}

/** Profit on a winning place bet (whole chips: bet 6s on 6 and 8, 5s on the rest). */
export function placeProfit(number: Point, amount: number): number {
  const [num, den] =
    number === 6 || number === 8 ? [7, 6] : number === 5 || number === 9 ? [7, 5] : [9, 5];
  return Math.floor((amount * num) / den);
}

/** The commission on a buy or lay bet: 5%, at least 1 chip, rounded down. */
export const vig = (amount: number) => Math.max(1, Math.floor(amount * VIG));

/** Profit on a winning buy bet: true odds, less 5% of the bet. */
export function buyProfit(number: Point, amount: number): number {
  const [num, den] = trueOdds(number);
  return Math.floor((amount * num) / den) - vig(amount);
}

/** Profit on a winning lay bet: true odds against the number, less 5% of the win. */
export function layProfit(number: Point, amount: number): number {
  const [num, den] = trueOdds(number);
  const win = Math.floor((amount * den) / num);
  return win - vig(win);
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

/** Hop dice, lowest first (so 5-2 and 2-5 are the same bet). */
export const hopDice = (d: readonly [number, number]): [number, number] =>
  d[0] <= d[1] ? [d[0], d[1]] : [d[1], d[0]];

const isLine = (on: OddsOn): on is LineBet => on === 'pass' || on === 'dontPass';

/** The bets an odds bet sits behind (its line bet, or the come bet on its number). */
function backing(bet: { on: OddsOn; point?: Point }, mine: readonly TableBet[]): TableBet[] {
  return mine.filter((b) =>
    isLine(bet.on) ? b.type === bet.on : b.type === bet.on && b.point === bet.point,
  );
}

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
    case 'buy':
    case 'lay':
    case 'big':
    case 'hard':
      return null;
    case 'prop':
      if (bet.prop === 'horn' && bet.amount % 4)
        return 'A horn bet is split four ways: bet a multiple of 4';
      if (bet.prop === 'ce' && bet.amount % 2) return 'C&E is split two ways: bet an even amount';
      return null;
    case 'hop': {
      const ok = bet.dice.every((d) => Number.isInteger(d) && d >= 1 && d <= 6);
      return ok ? null : 'Each die shows 1 to 6';
    }
    case 'odds': {
      const line = isLine(bet.on);
      const p = line ? point : (bet.point ?? null);
      if (p === null)
        return line
          ? 'Odds go behind a line bet once there’s a point'
          : 'Odds on a come bet go on once it has moved to a number';
      const base = backing(bet, mine).reduce((s, b) => s + b.amount, 0);
      if (base === 0)
        return line
          ? `Put a ${bet.on === 'pass' ? 'pass line' : 'don’t pass'} bet down first`
          : `You have no ${bet.on === 'come' ? 'come' : 'don’t come'} bet on ${p}`;
      const already = mine
        .filter((b) => b.type === 'odds' && b.on === bet.on && (line || b.point === bet.point))
        .reduce((s, b) => s + b.amount, 0);
      const most = maxOdds(bet.on, p, base);
      if (already + bet.amount > most)
        return `Odds on ${p} can be at most ${most} chips behind that bet`;
      return null;
    }
  }
}

/** Why a bet can't be taken down, or null if it can. */
export function removalError(bet: TableBet, point: Point | null): string | null {
  if (bet.type === 'pass' && point !== null) return 'A pass line bet stays up once there’s a point';
  if (bet.type === 'come' && bet.point) return 'A come bet stays up once it’s on a number';
  return null;
}

/** Odds that ride on a bet (they come down with it). */
export function oddsBehind(bet: TableBet, mine: readonly TableBet[]): TableBet[] {
  if (
    bet.type !== 'dontPass' &&
    bet.type !== 'dontCome' &&
    bet.type !== 'pass' &&
    bet.type !== 'come'
  )
    return [];
  return mine.filter(
    (o) =>
      o.type === 'odds' &&
      o.on === bet.type &&
      (bet.type === 'pass' || bet.type === 'dontPass' || o.point === bet.point),
  );
}

export type BetResult = 'win' | 'lose' | 'push' | 'stay';

export interface BetOutcome {
  bet: TableBet;
  result: BetResult;
  /**
   * Chips handed back: stake plus winnings, the stake on a push, else 0. For
   * a bet that won and stays up, just the winnings.
   */
  returned: number;
  /** Won, and stays on the table (place, buy, lay, big 6/8, hardways). */
  stays?: boolean;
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

/**
 * Settle one bet against a roll, given the table's point before it.
 * `working`: the player's place, buy and hardway bets (and come odds) play on
 * come-out rolls too.
 */
function settle(bet: TableBet, point: Point | null, dice: Dice, working: boolean): BetOutcome {
  const total = dice[0] + dice[1];
  const win = (profit: number): BetOutcome => ({
    bet,
    result: 'win',
    returned: bet.amount + profit,
  });
  const lose: BetOutcome = { bet, result: 'lose', returned: 0 };
  // Paid the winnings; the bet itself stays up for the next roll.
  const winUp = (profit: number): BetOutcome => ({
    bet,
    result: 'win',
    returned: profit,
    stays: true,
  });
  const push: BetOutcome = { bet, result: 'push', returned: bet.amount };
  const stay = (moved: TableBet = bet): BetOutcome => ({ bet: moved, result: 'stay', returned: 0 });
  const off = point === null && !working;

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
    case 'buy':
      if (off) return stay();
      if (total === bet.number)
        return winUp(
          bet.type === 'place'
            ? placeProfit(bet.number, bet.amount)
            : buyProfit(bet.number, bet.amount),
        );
      return total === 7 ? lose : stay();
    case 'lay':
      if (total === 7) return winUp(layProfit(bet.number, bet.amount));
      return total === bet.number ? lose : stay();
    case 'big':
      if (total === bet.number) return winUp(bet.amount);
      return total === 7 ? lose : stay();
    case 'hard': {
      if (off) return stay();
      if (total === 7) return lose;
      if (total !== bet.number) return stay();
      return dice[0] === dice[1] ? winUp(bet.amount * hardMultiple(bet.number)) : lose;
    }
    case 'prop': {
      const back = propReturn(bet.prop, bet.amount, total);
      return back > 0 ? { bet, result: 'win', returned: back } : lose;
    }
    case 'hop': {
      const [a, b] = hopDice(dice);
      const hit = a === bet.dice[0] && b === bet.dice[1];
      return hit ? win(bet.amount * (a === b ? 30 : 15)) : lose;
    }
    case 'odds': {
      const p = isLine(bet.on) ? point : (bet.point ?? null);
      if (p === null) return push; // can't happen (odds need a point), but never keep chips
      // Odds on a come bet are off on the come-out: the come bet settles, the odds come back.
      if (bet.on === 'come' && off) return total === p || total === 7 ? push : stay();
      if (taking(bet.on)) {
        if (total === p) return win(oddsProfit(bet.on, p, bet.amount));
        return total === 7 ? lose : stay();
      }
      if (total === 7) return win(oddsProfit(bet.on, p, bet.amount));
      return total === p ? lose : stay();
    }
  }
}

/** Settle every bet on the table against a roll. */
export function resolveRoll(
  bets: readonly TableBet[],
  point: Point | null,
  dice: Dice,
  working = false,
): RollResult {
  const total = dice[0] + dice[1];
  const outcomes = bets.map((b) => settle(b, point, dice, working));
  let next: Point | null = point;
  if (point === null) next = isPoint(total) ? total : null;
  else if (total === point || total === 7) next = null;
  return {
    outcomes,
    remaining: outcomes.filter((o) => o.result === 'stay' || o.stays).map((o) => o.bet),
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
      return `odds-${b.on}${!isLine(b.on) && b.point ? b.point : ''}`;
    case 'place':
    case 'buy':
    case 'lay':
    case 'big':
    case 'hard':
      return `${b.type}${b.number}`;
    case 'prop':
      return b.prop;
    case 'hop':
      return `hop${b.dice[0]}${b.dice[1]}`;
    default:
      return b.point ? `${b.type}${b.point}` : b.type;
  }
}
