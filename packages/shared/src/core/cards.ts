/**
 * Playing cards for a standard 52-card deck.
 *
 * Ranks are numbers (2–14, where 11 = J, 12 = Q, 13 = K, 14 = A) so hand
 * evaluation can compare them with plain arithmetic.
 */
export const SUITS = ['c', 'd', 'h', 's'] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;
export type Rank = (typeof RANKS)[number];

export interface Card {
  readonly rank: Rank;
  readonly suit: Suit;
}

const RANK_CHARS: Record<Rank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: 'T',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};
const CHAR_TO_RANK = new Map<string, Rank>(RANKS.map((r) => [RANK_CHARS[r], r] as const));

/** Short text form used in logs, tests and the wire protocol, e.g. "As", "Td", "7c". */
export function cardToString(card: Card): string {
  return RANK_CHARS[card.rank] + card.suit;
}

/** Parse the short text form produced by {@link cardToString}. Throws on invalid input. */
export function parseCard(text: string): Card {
  const rank = CHAR_TO_RANK.get(text[0]?.toUpperCase() ?? '');
  const suit = text[1]?.toLowerCase();
  if (text.length !== 2 || rank === undefined || !SUITS.includes(suit as Suit)) {
    throw new Error(`Invalid card: "${text}"`);
  }
  return { rank, suit: suit as Suit };
}

/** Parse a space-separated list of cards, e.g. "As Kd 7c". */
export function parseCards(text: string): Card[] {
  return text.trim().split(/\s+/).filter(Boolean).map(parseCard);
}

/** A fresh, unshuffled 52-card deck in a fixed order (by suit, then rank). */
export function createDeck(): Card[] {
  return SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })));
}
