import { describe, expect, it } from 'vitest';
import { cardToString, createDeck, parseCard, parseCards } from './cards';

describe('createDeck', () => {
  it('contains 52 unique cards', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map(cardToString)).size).toBe(52);
  });

  it('has 13 cards of each suit', () => {
    const deck = createDeck();
    for (const suit of ['c', 'd', 'h', 's']) {
      expect(deck.filter((c) => c.suit === suit)).toHaveLength(13);
    }
  });
});

describe('card text format', () => {
  it('round-trips every card through toString and parse', () => {
    for (const card of createDeck()) {
      expect(parseCard(cardToString(card))).toEqual(card);
    }
  });

  it('formats face cards and tens with letters', () => {
    expect(cardToString({ rank: 14, suit: 's' })).toBe('As');
    expect(cardToString({ rank: 10, suit: 'd' })).toBe('Td');
    expect(cardToString({ rank: 11, suit: 'h' })).toBe('Jh');
  });

  it('accepts lowercase ranks', () => {
    expect(parseCard('kc')).toEqual({ rank: 13, suit: 'c' });
  });

  it.each(['', 'A', 'Asx', '1s', 'Ax', '10s'])('rejects invalid card "%s"', (text) => {
    expect(() => parseCard(text)).toThrow(/Invalid card/);
  });

  it('parses a list of cards', () => {
    expect(parseCards(' As  Kd 7c ').map(cardToString)).toEqual(['As', 'Kd', '7c']);
  });
});
