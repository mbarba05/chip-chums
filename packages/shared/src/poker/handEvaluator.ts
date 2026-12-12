/**
 * Poker hand evaluation.
 *
 * Every 5-card hand is reduced to a single integer `score` so that comparing
 * two hands is just comparing two numbers. The score packs the hand category
 * and up to five tie-break ranks in base 15 (ranks are 2–14, so each fits in
 * one base-15 digit):
 *
 *   score = category·15⁵ + r1·15⁴ + r2·15³ + r3·15² + r4·15 + r5
 *
 * The tie-break ranks are ordered by importance. For a full house that's
 * [trips rank, pair rank]; for two pair it's [high pair, low pair, kicker].
 *
 * For 6 or 7 cards (Texas Hold'em: 2 hole + 5 board) we try all C(7,5) = 21
 * five-card subsets and keep the best. That's fast enough for a game server
 * and far easier to verify than lookup-table evaluators.
 */
import type { Card, Rank } from '../core/cards';

export enum HandCategory {
  HighCard = 0,
  Pair = 1,
  TwoPair = 2,
  ThreeOfAKind = 3,
  Straight = 4,
  Flush = 5,
  FullHouse = 6,
  FourOfAKind = 7,
  StraightFlush = 8,
}

export const HAND_CATEGORY_NAMES: Record<HandCategory, string> = {
  [HandCategory.HighCard]: 'High Card',
  [HandCategory.Pair]: 'Pair',
  [HandCategory.TwoPair]: 'Two Pair',
  [HandCategory.ThreeOfAKind]: 'Three of a Kind',
  [HandCategory.Straight]: 'Straight',
  [HandCategory.Flush]: 'Flush',
  [HandCategory.FullHouse]: 'Full House',
  [HandCategory.FourOfAKind]: 'Four of a Kind',
  [HandCategory.StraightFlush]: 'Straight Flush',
};

export interface HandValue {
  category: HandCategory;
  /** Higher is better; equal scores split the pot. */
  score: number;
  /** The five cards that make the hand, most important first. */
  cards: Card[];
  /** Human-readable name, e.g. "Full House" or "Royal Flush". */
  name: string;
}

const BASE = 15;

/** Returns the straight's high card, or 0 if the (sorted, unique) ranks aren't a straight. */
function straightHigh(uniqueDesc: Rank[]): number {
  if (uniqueDesc.length !== 5) return 0;
  const [first, , , , last] = uniqueDesc as [Rank, Rank, Rank, Rank, Rank];
  if (first - last === 4) return first;
  // The "wheel": A-2-3-4-5, where the ace plays low and the hand is 5-high.
  if (first === 14 && uniqueDesc[1] === 5 && last === 2) return 5;
  return 0;
}

/** Evaluate exactly five cards. */
export function evaluateFive(cards: readonly Card[]): HandValue {
  if (cards.length !== 5) throw new Error(`evaluateFive needs 5 cards, got ${cards.length}`);

  // Group by rank: [rank, count], sorted by count then rank (both descending).
  const counts = new Map<Rank, number>();
  for (const c of cards) counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const pattern = groups.map(([, n]) => n).join('');

  const uniqueDesc = groups.map(([r]) => r).sort((a, b) => b - a);
  const isFlush = cards.every((c) => c.suit === cards[0]!.suit);
  const high = straightHigh(uniqueDesc);

  let category: HandCategory;
  let tiebreak: number[];
  if (high && isFlush) [category, tiebreak] = [HandCategory.StraightFlush, [high]];
  else if (pattern === '41')
    [category, tiebreak] = [HandCategory.FourOfAKind, groups.map(([r]) => r)];
  else if (pattern === '32')
    [category, tiebreak] = [HandCategory.FullHouse, groups.map(([r]) => r)];
  else if (isFlush) [category, tiebreak] = [HandCategory.Flush, uniqueDesc];
  else if (high) [category, tiebreak] = [HandCategory.Straight, [high]];
  else if (pattern === '311')
    [category, tiebreak] = [HandCategory.ThreeOfAKind, groups.map(([r]) => r)];
  else if (pattern === '221') [category, tiebreak] = [HandCategory.TwoPair, groups.map(([r]) => r)];
  else if (pattern === '2111') [category, tiebreak] = [HandCategory.Pair, groups.map(([r]) => r)];
  else [category, tiebreak] = [HandCategory.HighCard, uniqueDesc];

  let score = category;
  for (let i = 0; i < 5; i++) score = score * BASE + (tiebreak[i] ?? 0);

  // Order the cards for display: by group importance, then rank. A wheel shows 5-4-3-2-A.
  const order = (r: Rank) => groups.findIndex(([g]) => g === r);
  const sorted = [...cards].sort((a, b) => order(a.rank) - order(b.rank) || b.rank - a.rank);
  if (high === 5) sorted.push(sorted.shift()!);

  const name =
    category === HandCategory.StraightFlush && high === 14
      ? 'Royal Flush'
      : HAND_CATEGORY_NAMES[category];

  return { category, score, cards: sorted, name };
}

/** All k-element combinations of `items`. */
function combinations<T>(items: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const pick: T[] = [];
  const recurse = (start: number) => {
    if (pick.length === k) return void out.push(pick.slice());
    for (let i = start; i <= items.length - (k - pick.length); i++) {
      pick.push(items[i]!);
      recurse(i + 1);
      pick.pop();
    }
  };
  recurse(0);
  return out;
}

/** Best five-card hand from 5–7 cards. */
export function evaluateHand(cards: readonly Card[]): HandValue {
  if (cards.length < 5 || cards.length > 7) {
    throw new Error(`evaluateHand needs 5–7 cards, got ${cards.length}`);
  }
  let best: HandValue | undefined;
  for (const five of combinations(cards, 5)) {
    const value = evaluateFive(five);
    if (!best || value.score > best.score) best = value;
  }
  return best!;
}

/** Positive if `a` beats `b`, negative if `b` wins, 0 for a tie. */
export function compareHands(a: HandValue, b: HandValue): number {
  return a.score - b.score;
}
