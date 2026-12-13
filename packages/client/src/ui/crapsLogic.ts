/**
 * The craps screen's rules of presentation, kept pure for testing: which bet
 * spots there are and when each is open, what's on them, and what to say
 * about a roll.
 */
import { craps, type CrapsView } from '@chip-chums/shared';

/** How long the 3D dice tumble before the result is shown. */
export const DICE_ROLL_MS = 1400;

/** Die faces ⚀–⚅ for 1–6. */
export const DIE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

export type SpotKey = 'pass' | 'dontPass' | 'come' | 'dontCome' | 'field' | 'odds';

export interface Spot {
  key: SpotKey;
  label: string;
  /** What it pays, in a few words. */
  pays: string;
}

export const SPOTS: Spot[] = [
  { key: 'pass', label: 'Pass Line', pays: 'Win on 7, 11 or the point · 1:1' },
  { key: 'dontPass', label: 'Don’t Pass', pays: 'Win on 2, 3 or a 7 before the point · 1:1' },
  { key: 'come', label: 'Come', pays: 'A pass line bet, starting now · 1:1' },
  { key: 'dontCome', label: 'Don’t Come', pays: 'A don’t pass bet, starting now · 1:1' },
  { key: 'field', label: 'Field', pays: '2, 3, 4, 9, 10, 11, 12 · 2 pays 2:1, 12 pays 3:1' },
  { key: 'odds', label: 'Odds', pays: 'Behind your line bet, true odds, up to 3×' },
];

/** The line bet a player's odds would back, if they have one. */
export function lineBetOf(mine: readonly craps.TableBet[]): craps.LineBet | null {
  const line = mine.find((b) => b.type === 'pass' || b.type === 'dontPass');
  return line ? (line.type as craps.LineBet) : null;
}

/** The bet a click on a spot places, or null if that spot has no meaning yet (odds with no line). */
export function betFor(
  key: SpotKey,
  amount: number,
  mine: readonly craps.TableBet[],
): craps.CrapsBet | null {
  if (key !== 'odds') return { type: key, amount };
  const on = lineBetOf(mine);
  return on ? { type: 'odds', on, amount } : null;
}

/** Why a spot is closed right now (shown as a tooltip), or null if it's open. */
export function spotClosed(
  key: SpotKey,
  view: CrapsView,
  mine: readonly craps.TableBet[],
): string | null {
  if (view.phase !== 'betting') return 'Wait for the dice to settle';
  const bet = betFor(key, 1, mine);
  if (!bet)
    return view.point === null ? 'Odds go on once there’s a point' : 'Make a line bet first';
  // Amount 1 always passes the amount checks; this asks only "is it allowed now?"
  const error = craps.placementError(bet, view.point, mine);
  return error && !/at most/.test(error) ? error : null;
}

/** Chips a player has on a spot (come bets on their points included). */
export function stakedOn(mine: readonly craps.TableBet[], key: SpotKey): number {
  return mine.filter((b) => b.type === key).reduce((s, b) => s + b.amount, 0);
}

export const totalOf = (bets: readonly craps.TableBet[]) => bets.reduce((s, b) => s + b.amount, 0);

/** Short description of a bet on the table, e.g. "Come on 9 · 10". */
export function describeBet(b: craps.TableBet): string {
  const name = SPOTS.find((s) => s.key === b.type)!.label;
  const on = b.type === 'odds' ? ` (${b.on === 'pass' ? 'pass' : 'don’t pass'})` : '';
  const point = b.point ? ` on ${b.point}` : '';
  return `${name}${on}${point}`;
}

/**
 * The banner after a roll: the stickman's call, and how it went for you.
 * `back` is what your decided bets returned (stake plus winnings).
 */
export function resultBanner(
  view: CrapsView,
  me: string,
): { text: string; win: boolean; back: number } {
  const r = view.lastRoll;
  if (!r) return { text: '', win: false, back: 0 };
  const call = craps.callRoll(r.dice, r.point);
  const back = r.returned[me];
  if (back === undefined) return { text: call, win: false, back: 0 };
  const lost = r.lost[me] ?? 0;
  const parts = [call];
  if (back > 0) parts.push(`You get ${back.toLocaleString('en-US')} back`);
  if (lost > 0) parts.push(`You lost ${lost.toLocaleString('en-US')}`);
  return { text: parts.join(' · '), win: back > 0, back };
}
