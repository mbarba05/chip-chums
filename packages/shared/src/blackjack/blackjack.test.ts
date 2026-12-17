import { describe, expect, it } from 'vitest';
import { cardToString, parseCards, type Card } from '../core/cards';
import { createRng } from '../core/rng';
import {
  IllegalBlackjackActionError,
  applyBlackjackAction,
  getBlackjackActions,
  handTotal,
  startRound,
  insuranceOffer,
  threesKind,
  type BlackjackAction,
  type BlackjackState,
} from './blackjack';

/**
 * Deal from a stacked shoe. Deal order: each player's 1st card, dealer's 1st,
 * each player's 2nd, dealer's 2nd (the hole card), then hits in order.
 */
function round(
  shoe: string,
  players: Array<{ id: string; stack: number; bet: number; pairs?: number; threes?: number }> = [
    { id: 'A', stack: 100, bet: 10 },
  ],
): BlackjackState {
  return startRound({ players, seed: 'unused', shoeOverride: parseCards(shoe) });
}

const act = (s: BlackjackState, ...steps: Array<[string, BlackjackAction]>) =>
  steps.reduce((state, [id, a]) => applyBlackjackAction(state, id, a), s);

const stackOf = (s: BlackjackState, id: string) => s.players.find((p) => p.id === id)!.stack;

describe('handTotal', () => {
  it.each([
    ['Tc 7d', 17, false],
    ['Ac 6d', 17, true],
    ['Ac 6d Tc', 17, false],
    ['Ac Ad', 12, true],
    ['Ac Ad Ah As', 14, true],
    ['Kc Qd', 20, false],
    ['Kc Qd 5h', 25, false],
    ['Ac Kd', 21, true],
  ])('%s → %i (soft: %s)', (cards, total, soft) => {
    expect(handTotal(parseCards(cards))).toEqual({ total, soft });
  });
});

describe('naturals', () => {
  it('pays a player blackjack 3:2 and the dealer does not draw', () => {
    const s = round('As 9c Kd 7h 5c');
    expect(s.isComplete).toBe(true);
    expect(s.players[0]!.hands[0]!.outcome).toBe('blackjack');
    expect(stackOf(s, 'A')).toBe(115);
    expect(s.dealer).toHaveLength(2);
  });

  it('a dealer blackjack ends the round immediately', () => {
    // An ace up: insurance is offered first; turned down, the dealer peeks.
    const s = act(round('Kc Ad Qh Kd'), ['A', 'noInsurance']);
    expect(s.isComplete).toBe(true);
    expect(s.players[0]!.hands[0]!.outcome).toBe('lose');
    expect(stackOf(s, 'A')).toBe(90);
  });

  it('blackjack against dealer blackjack is a push', () => {
    const s = act(round('As Ad Kd Kh'), ['A', 'noInsurance']);
    expect(s.players[0]!.hands[0]!.outcome).toBe('push');
    expect(stackOf(s, 'A')).toBe(100);
  });

  it('rounds 3:2 down to whole chips', () => {
    const s = round('As 9c Kd 7h', [{ id: 'A', stack: 100, bet: 15 }]);
    expect(stackOf(s, 'A')).toBe(100 - 15 + 15 + 22);
  });
});

describe('playing a hand', () => {
  it('busting loses and the dealer does not need to draw', () => {
    const s = act(round('Tc 9d 6h 8c Kd'), ['A', 'hit']);
    expect(s.players[0]!.hands[0]!.outcome).toBe('bust');
    expect(s.dealer).toHaveLength(2);
    expect(stackOf(s, 'A')).toBe(90);
  });

  it('keeps the turn on a hand that can still hit', () => {
    const s = act(round('Tc 9d 2h 8c 3d 2s'), ['A', 'hit']);
    expect(s.isComplete).toBe(false);
    expect(getBlackjackActions(s)).toMatchObject({ playerId: 'A', canHit: true, canDouble: false });
  });

  it('the dealer stands on soft 17', () => {
    const s = act(round('Tc Ad 8h 6c 9s'), ['A', 'noInsurance'], ['A', 'stand']);
    expect(s.dealer.map(cardToString)).toEqual(['Ad', '6c']);
    expect(s.players[0]!.hands[0]!.outcome).toBe('win');
    expect(stackOf(s, 'A')).toBe(110);
  });

  it('the dealer hits 16 and can bust', () => {
    const s = act(round('Tc 6d 9h Th 9s'), ['A', 'stand']);
    expect(s.dealer).toHaveLength(3);
    expect(s.players[0]!.hands[0]!.outcome).toBe('win');
  });

  it('equal totals push', () => {
    const s = act(round('Tc Td 8h 8c'), ['A', 'stand']);
    expect(s.players[0]!.hands[0]!.outcome).toBe('push');
    expect(stackOf(s, 'A')).toBe(100);
  });

  it('doubling doubles the bet and takes exactly one card', () => {
    const s = act(round('6c 9d 5h 7d Tc 8s'), ['A', 'double']);
    const hand = s.players[0]!.hands[0]!;
    expect(hand).toMatchObject({ bet: 20, doubled: true, outcome: 'win' });
    expect(hand.cards).toHaveLength(3);
    expect(stackOf(s, 'A')).toBe(120);
  });

  it('auto-stands on 21', () => {
    const s = act(round('5c 9d 6h 7d Tc 9s'), ['A', 'hit']);
    expect(s.players[0]!.hands[0]!.done).toBe(true);
    expect(s.isComplete).toBe(true);
  });
});

describe('splitting', () => {
  it('splits a pair into two hands that are played in order', () => {
    let s = act(round('8c 9d 8h 7d 3c Ts Th Kc'), ['A', 'split']);
    expect(s.players[0]!.hands.map((h) => h.cards.map(cardToString))).toEqual([
      ['8c', '3c'],
      ['8h', 'Ts'],
    ]);
    expect(stackOf(s, 'A')).toBe(80);
    expect(getBlackjackActions(s)).toMatchObject({ handIndex: 0, canSplit: false });
    s = act(s, ['A', 'hit'], ['A', 'stand']); // 8+3+T = 21 auto-stands, then stand on 18
    expect(s.dealer.map(cardToString)).toEqual(['9d', '7d', 'Kc']);
    expect(s.players[0]!.hands.map((h) => h.outcome)).toEqual(['win', 'win']);
    expect(stackOf(s, 'A')).toBe(120);
  });

  it('split aces get one card each, and 21 there pays 1:1 not 3:2', () => {
    const s = act(round('Ac 9d Ad 7d Kc 5s Tc'), ['A', 'split']);
    expect(s.isComplete).toBe(true);
    expect(s.players[0]!.hands.map((h) => h.outcome)).toEqual(['win', 'win']);
    expect(stackOf(s, 'A')).toBe(120);
  });

  it('allows splitting unequal ten-value cards', () => {
    expect(getBlackjackActions(round('Kc 9d Qh 7d'))).toMatchObject({ canSplit: true });
  });

  it('refuses to split a non-pair or when the player cannot cover it', () => {
    expect(() => act(round('Kc 9d 5h 7d'), ['A', 'split'])).toThrow(IllegalBlackjackActionError);
    const poor = round('8c 9d 8h 7d', [{ id: 'A', stack: 15, bet: 10 }]);
    expect(getBlackjackActions(poor)).toMatchObject({ canSplit: false, canDouble: false });
  });
});

describe('multiple players', () => {
  const players = [
    { id: 'A', stack: 100, bet: 10 },
    { id: 'B', stack: 100, bet: 20 },
  ];

  it('plays seats in order, then the dealer', () => {
    // A: T,7  B: 9,9  dealer: 6, T
    let s = round('Tc 9d 6h 7d 9s Th 5c', players);
    expect(getBlackjackActions(s)?.playerId).toBe('A');
    expect(() => applyBlackjackAction(s, 'B', 'stand')).toThrow(/not your turn/);
    s = act(s, ['A', 'stand']);
    expect(getBlackjackActions(s)?.playerId).toBe('B');
    s = act(s, ['B', 'stand']);
    expect(s.isComplete).toBe(true);
    // dealer 16 draws 5 → 21: both players lose
    expect(stackOf(s, 'A')).toBe(90);
    expect(stackOf(s, 'B')).toBe(80);
  });

  it('rejects bets outside the table limits', () => {
    expect(() => round('Tc 9d 6h 7d', [{ id: 'A', stack: 100, bet: 5 }])).toThrow(/between/);
    expect(() => round('Tc 9d 6h 7d', [{ id: 'A', stack: 50, bet: 60 }])).toThrow(/cannot cover/);
  });
});

describe('fuzz: random legal play from real shuffled shoes', () => {
  it('every round settles with valid payouts (1000 rounds)', () => {
    const rng = createRng('bj-fuzz');
    for (let r = 0; r < 1000; r++) {
      const n = 1 + rng.int(4);
      const players = Array.from({ length: n }, (_, i) => ({
        id: `P${i}`,
        stack: 500,
        bet: 10 + rng.int(91),
      }));
      let s = startRound({ players, seed: `bj-${r}` });
      for (let guard = 0; !s.isComplete; guard++) {
        expect(guard).toBeLessThan(50);
        if (s.insurance) {
          const id = s.insurance.pending[0]!;
          s = applyBlackjackAction(s, id, rng.int(2) ? 'insure' : 'noInsurance');
          continue;
        }
        const legal = getBlackjackActions(s)!;
        const options: BlackjackAction[] = ['hit', 'stand'];
        if (legal.canDouble) options.push('double');
        if (legal.canSplit) options.push('split');
        s = applyBlackjackAction(s, legal.playerId, options[rng.int(options.length)]!);
      }
      for (const p of s.players) {
        expect(p.stack).toBeGreaterThanOrEqual(0);
        if (p.insurance) expect([0, p.insurance.bet * 3]).toContain(p.insurance.payout);
        for (const h of p.hands) {
          expect(h.outcome).not.toBeNull();
          expect([0, h.bet, h.bet * 2, h.bet + Math.floor(h.bet * 1.5)]).toContain(h.payout);
        }
      }
    }
  });
});

describe('Perfect Pairs', () => {
  const withPairs = (pairs: number) => [{ id: 'A', stack: 100, bet: 10, pairs }];

  it.each([
    ['8c 9c 8h 7h Td', 'mixed', 6],
    ['8h 9c 8d 7h Td', 'colored', 12],
    ['8s 9c 8s 7h Td', 'perfect', 25],
  ] as const)('%s is a %s pair, paying %i:1 when the round settles', (shoe, kind, pays) => {
    let s = round(shoe, withPairs(5));
    expect(s.players[0]!.pairs).toMatchObject({ bet: 5, result: kind, payout: 0 });
    expect(stackOf(s, 'A')).toBe(85); // both bets are on the felt
    s = act(s, ['A', 'stand']); // 16 against the dealer's 16: they draw a 10 and bust
    expect(s.players[0]!.pairs!.payout).toBe(5 * (pays + 1));
    expect(stackOf(s, 'A')).toBe(85 + 20 + 5 * (pays + 1));
  });

  it('loses the side bet without a pair, whatever the hand does', () => {
    let s = round('8c 9c 7h 7h Td', withPairs(5));
    expect(s.players[0]!.pairs!.result).toBeNull();
    s = act(s, ['A', 'stand']);
    expect(s.players[0]!.pairs!.payout).toBe(0);
    expect(stackOf(s, 'A')).toBe(85 + 20); // the main bet won, the side bet didn't
  });

  it('still pays a pair when the dealer has blackjack', () => {
    const s = act(round('8c Ad 8h Kd', withPairs(5)), ['A', 'noInsurance']);
    expect(s.isComplete).toBe(true);
    expect(stackOf(s, 'A')).toBe(85 + 35);
  });

  it('is at most the main bet, and has to be covered too', () => {
    expect(() => round('8c 9c 8h 7h', withPairs(11))).toThrow(/up to the main bet/);
    expect(() => round('8c 9c 8h 7h', [{ id: 'A', stack: 15, bet: 10, pairs: 6 }])).toThrow(
      /cannot cover/,
    );
  });
});

describe('insurance', () => {
  it('is offered with an ace up, before anyone plays, for half the bet', () => {
    const s = round('9c Ad 7h 6d Tc', [{ id: 'A', stack: 100, bet: 20 }]);
    expect(s.insurance).toEqual({ pending: ['A'] });
    expect(insuranceOffer(s, 'A')).toBe(10);
    expect(getBlackjackActions(s)).toBeNull(); // nobody plays yet
    expect(() => act(s, ['A', 'hit'])).toThrow(IllegalBlackjackActionError);
  });

  it('pays 2:1 when the dealer has blackjack', () => {
    const s = act(round('9c Ad 7h Kd', [{ id: 'A', stack: 100, bet: 20 }]), ['A', 'insure']);
    expect(s.isComplete).toBe(true);
    expect(s.players[0]!.insurance).toEqual({ bet: 10, payout: 30 });
    // Lost the 20, but the insurance made it back: a wash, as it should be.
    expect(stackOf(s, 'A')).toBe(100);
  });

  it('is lost when the dealer doesn’t have it, and play goes on', () => {
    let s = act(round('9c Ad 7h 6d Tc', [{ id: 'A', stack: 100, bet: 20 }]), ['A', 'insure']);
    expect(s.insurance).toBeNull();
    expect(s.isComplete).toBe(false);
    expect(stackOf(s, 'A')).toBe(70);
    s = act(s, ['A', 'stand']); // 16 against A-6 (soft 17): dealer stands, A loses
    expect(s.players[0]!.insurance).toEqual({ bet: 10, payout: 0 });
    expect(stackOf(s, 'A')).toBe(70);
  });

  it('waits for everyone, and only asks those who can cover it', () => {
    let s = round('9c 8c Ad 7h 9h 6d Tc', [
      { id: 'A', stack: 100, bet: 20 },
      { id: 'B', stack: 24, bet: 20 }, // 4 left: can't cover 10
    ]);
    expect(s.insurance).toEqual({ pending: ['A'] });
    s = act(s, ['A', 'noInsurance']);
    expect(s.insurance).toBeNull();
    expect(getBlackjackActions(s)!.playerId).toBe('A');
    expect(() => act(s, ['B', 'insure'])).toThrow(/no insurance/);
  });

  it('on your own blackjack is even money', () => {
    const won = act(round('As Ad Kh Kd', [{ id: 'A', stack: 100, bet: 20 }]), ['A', 'insure']);
    const lost = act(round('As Ad Kh 6d', [{ id: 'A', stack: 100, bet: 20 }]), ['A', 'insure']);
    // Either way you end up 20 ahead: the bet's worth paid 1:1.
    expect(stackOf(won, 'A')).toBe(120);
    expect(stackOf(lost, 'A')).toBe(120);
  });
});

describe('21+3', () => {
  const card = (s: string) => parseCards(s)[0]!;
  it.each([
    ['9h Th Jh', 'straightFlush'],
    ['7c 7d 7h', 'trips'],
    ['7d 7d 7d', 'suitedTrips'],
    ['2c 9c Kc', 'flush'],
    ['Qd Kc Ah', 'straight'],
    ['Ad 2c 3h', 'straight'],
    ['Kd Ac 2h', null],
    ['2c 9d Kc', null],
  ] as const)('%s is %s', (cards, kind) => {
    const [a, b, up] = cards.split(' ').map(card) as [Card, Card, Card];
    expect(threesKind(a, b, up)).toBe(kind);
  });

  it('uses the dealer’s up card, and pays when the round settles', () => {
    // A gets 9h and Th; the dealer shows Jh: a straight flush, 40:1.
    let s = round('9h Jh Th 6c Tc', [{ id: 'A', stack: 100, bet: 10, threes: 5 }]);
    expect(s.players[0]!.threes).toMatchObject({ bet: 5, result: 'straightFlush', payout: 0 });
    expect(stackOf(s, 'A')).toBe(85);
    s = act(s, ['A', 'stand']); // 19 against 16: the dealer draws a ten and busts
    expect(s.players[0]!.threes!.payout).toBe(5 * 41);
    expect(stackOf(s, 'A')).toBe(85 + 20 + 205);
  });

  it('is at most the main bet, and both side bets have to be covered', () => {
    expect(() => round('8c 9c 8h 7h', [{ id: 'A', stack: 100, bet: 10, threes: 11 }])).toThrow(
      /up to the main bet/,
    );
    expect(() =>
      round('8c 9c 8h 7h', [{ id: 'A', stack: 20, bet: 10, pairs: 5, threes: 6 }]),
    ).toThrow(/cannot cover/);
  });
});
