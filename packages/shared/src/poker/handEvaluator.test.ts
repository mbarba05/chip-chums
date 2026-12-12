import { describe, expect, it } from 'vitest';
import { cardToString, parseCards } from '../core/cards';
import { HandCategory, compareHands, evaluateFive, evaluateHand } from './handEvaluator';

const ev = (text: string) => evaluateHand(parseCards(text));

describe('evaluateFive: categories', () => {
  it.each([
    ['As Ks Qs Js Ts', HandCategory.StraightFlush, 'Royal Flush'],
    ['9h 8h 7h 6h 5h', HandCategory.StraightFlush, 'Straight Flush'],
    ['5d 4d 3d 2d Ad', HandCategory.StraightFlush, 'Straight Flush'],
    ['Qc Qd Qh Qs 2c', HandCategory.FourOfAKind, 'Four of a Kind'],
    ['Kc Kd Kh 3s 3c', HandCategory.FullHouse, 'Full House'],
    ['Ah Jh 8h 4h 2h', HandCategory.Flush, 'Flush'],
    ['Tc 9d 8h 7s 6c', HandCategory.Straight, 'Straight'],
    ['5c 4d 3h 2s Ac', HandCategory.Straight, 'Straight'],
    ['7c 7d 7h Ks 2c', HandCategory.ThreeOfAKind, 'Three of a Kind'],
    ['Jc Jd 4h 4s Ac', HandCategory.TwoPair, 'Two Pair'],
    ['9c 9d Ah 6s 2c', HandCategory.Pair, 'Pair'],
    ['Ac Qd 9h 6s 3c', HandCategory.HighCard, 'High Card'],
  ])('%s is a %s', (cards, category, name) => {
    const v = evaluateFive(parseCards(cards));
    expect(v.category).toBe(category);
    expect(v.name).toBe(name);
  });

  it('does not treat K-A-2-3-4 as a straight', () => {
    expect(ev('Kc Ad 2h 3s 4c').category).toBe(HandCategory.HighCard);
  });

  it('requires exactly five cards', () => {
    expect(() => evaluateFive(parseCards('As Ks Qs Js'))).toThrow();
  });
});

describe('ranking between categories', () => {
  it('orders every category correctly', () => {
    const ladder = [
      'Ac Qd 9h 6s 3c',
      '9c 9d Ah 6s 2c',
      'Jc Jd 4h 4s Ac',
      '7c 7d 7h Ks 2c',
      'Tc 9d 8h 7s 6c',
      'Ah Jh 8h 4h 2h',
      'Kc Kd Kh 3s 3c',
      'Qc Qd Qh Qs 2c',
      '9h 8h 7h 6h 5h',
    ].map(ev);
    for (let i = 1; i < ladder.length; i++) {
      expect(compareHands(ladder[i]!, ladder[i - 1]!)).toBeGreaterThan(0);
    }
  });
});

describe('tie-breaks within a category', () => {
  const beats = (a: string, b: string) => expect(compareHands(ev(a), ev(b))).toBeGreaterThan(0);

  it('the wheel is the lowest straight', () => beats('6c 5d 4h 3s 2c', '5c 4d 3h 2s Ac'));
  it('higher pair wins', () => beats('Tc Td 4h 3s 2c', '9c 9d Ah Ks Qc'));
  it('same pair falls to kickers', () => beats('9c 9d Ah 7s 2c', '9h 9s Ad 6s 5c'));
  it('two pair compares high pair, then low pair, then kicker', () => {
    beats('Kc Kd 2h 2s 3c', 'Qc Qd Jh Js Ac');
    beats('Kc Kd 5h 5s 3c', 'Kh Ks 4h 4s Ac');
    beats('Kc Kd 5h 5s 9c', 'Kh Ks 5d 5c 8c');
  });
  it('full house compares trips before the pair', () => beats('3c 3d 3h 2s 2c', '2h 2d 2s Ac Ad'));
  it('flush compares card by card', () => beats('Ah Jh 8h 4h 3h', 'As Js 8s 4s 2s'));
  it('quads compare the kicker', () => beats('Qc Qd Qh Qs 3c', 'Qc Qd Qh Qs 2c'));

  it('identical ranks in different suits tie', () => {
    expect(compareHands(ev('Ac Kd 9h 6s 3c'), ev('Ad Kc 9s 6h 3d'))).toBe(0);
  });
});

describe('evaluateHand with 7 cards (Texas Holdem)', () => {
  it('finds a flush hidden among seven cards', () => {
    const v = ev('Ah 2c Kh 9h 4d 7h 3h');
    expect(v.category).toBe(HandCategory.Flush);
    expect(v.cards.map(cardToString)).toEqual(['Ah', 'Kh', '9h', '7h', '3h']);
  });

  it('prefers a straight flush over trips and a plain flush', () => {
    expect(ev('Th 9h 8h 7h 6h Tc Td').category).toBe(HandCategory.StraightFlush);
  });

  it('builds the best full house from two sets of trips', () => {
    const v = ev('Kc Kd Kh 7s 7c 7d 2h');
    expect(v.category).toBe(HandCategory.FullHouse);
    expect(v.cards.map((c) => c.rank)).toEqual([13, 13, 13, 7, 7]);
  });

  it('uses the best kicker from the board', () => {
    expect(ev('Ac Ad Kh Qs 9c 4d 2h').cards.map((c) => c.rank)).toEqual([14, 14, 13, 12, 9]);
  });

  it('plays the board when hole cards do not help (split pot)', () => {
    const board = 'Ts Js Qs Ks As';
    expect(compareHands(ev(`2c 3d ${board}`), ev(`4h 5c ${board}`))).toBe(0);
  });

  it('shows the wheel as 5-4-3-2-A', () => {
    expect(ev('Ac 2d 3h 4s 5c Kd Kh').cards.map((c) => c.rank)).toEqual([5, 4, 3, 2, 14]);
  });

  it('rejects too few or too many cards', () => {
    expect(() => ev('As Ks Qs Js')).toThrow();
    expect(() => ev('As Ks Qs Js Ts 9s 8s 7s')).toThrow();
  });
});
