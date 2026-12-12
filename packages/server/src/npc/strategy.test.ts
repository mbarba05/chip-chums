import {
  createRng,
  parseCards,
  type BlackjackView,
  type HoldemHandView,
  type holdem,
} from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import {
  blackjackBet,
  blackjackDecision,
  pokerDecision,
  postflopStrength,
  preflopStrength,
  roundBet,
  rouletteBets,
  slotsBet,
} from './strategy';

const rng = () => createRng('npc-strategy').next;
const limits = { min: 10, max: 500 };

describe('roundBet', () => {
  it('rounds to the table minimum and respects limits and chips', () => {
    expect(roundBet(37, limits, 1000)).toBe(30);
    expect(roundBet(5, limits, 1000)).toBe(10);
    expect(roundBet(9999, limits, 1000)).toBe(500);
    expect(roundBet(300, limits, 120)).toBe(120);
  });
});

describe('hand strength', () => {
  it('ranks premium starting hands above junk', () => {
    const aces = preflopStrength(parseCards('As Ah'));
    const suitedConnectors = preflopStrength(parseCards('9h 8h'));
    const junk = preflopStrength(parseCards('7c 2d'));
    expect(aces).toBe(1);
    expect(suitedConnectors).toBeGreaterThan(junk);
    expect(junk).toBeLessThan(0.35);
  });

  it('values made hands and discounts playing the board', () => {
    const board = parseCards('Kd 9s 4h');
    expect(postflopStrength(parseCards('Kh Qc'), board)).toBeGreaterThan(0.5); // top pair
    expect(postflopStrength(parseCards('2c 3d'), parseCards('Kd Ks 9h'))).toBeLessThan(0.3); // board pair
    expect(postflopStrength(parseCards('2c 3d'), parseCards('Ah Kh Qh Jh Th'))).toBe(0.15); // royal on board
  });
});

function holdemView(
  hole: string,
  board: string,
  legal: Partial<holdem.LegalActions>,
): HoldemHandView {
  return {
    phase: 'playing',
    seats: [],
    blinds: { smallBlind: 5, bigBlind: 10 },
    maxBuyIn: 1000,
    nextHandAt: null,
    handNumber: 1,
    street: board ? 'flop' : 'preflop',
    board: board ? board.split(' ') : [],
    pot: 100,
    currentBet: legal.canCheck ? 0 : 50,
    dealerId: 'x',
    toAct: 'npc',
    turnDeadline: null,
    players: [
      {
        id: 'npc',
        stack: 900,
        bet: 0,
        committed: 10,
        folded: false,
        allIn: false,
        hole: hole.split(' '),
      },
    ],
    legal: {
      playerId: 'npc',
      canCheck: false,
      canCall: true,
      callAmount: 50,
      canRaise: true,
      canAllIn: true,
      minRaiseTo: 100,
      maxRaiseTo: 900,
      ...legal,
    },
    result: null,
    fairness: { commitment: null, seed: null },
  };
}

describe('pokerDecision', () => {
  it('folds junk to a big bet and continues with strong hands', () => {
    const random = rng();
    let folds = 0;
    let continues = 0;
    for (let i = 0; i < 200; i++) {
      if (pokerDecision(holdemView('7c 2d', 'Ks Qh 9d', {}), 'npc', random).type === 'fold')
        folds++;
      if (pokerDecision(holdemView('Kc Kd', 'Ks Qh 9d', {}), 'npc', random).type !== 'fold')
        continues++;
    }
    expect(folds).toBeGreaterThan(180);
    expect(continues).toBe(200);
  });

  it('only ever returns legal actions', () => {
    const random = rng();
    const legalities: Array<Partial<holdem.LegalActions>> = [
      { canCheck: true, canCall: false, callAmount: 0 },
      { canRaise: false },
      { canRaise: false, canCall: false, canAllIn: true, callAmount: 900 },
    ];
    for (let i = 0; i < 500; i++) {
      const legal = legalities[i % legalities.length]!;
      const view = holdemView(i % 2 ? 'As Ah' : '7c 2d', i % 3 ? 'Ks Qh 9d' : '', legal);
      const action = pokerDecision(view, 'npc', random);
      const l = view.legal!;
      if (action.type === 'check') expect(l.canCheck).toBe(true);
      if (action.type === 'call') expect(l.canCall).toBe(true);
      if (action.type === 'allIn') expect(l.canAllIn).toBe(true);
      if (action.type === 'raise') {
        expect(l.canRaise).toBe(true);
        expect(action.to).toBeGreaterThanOrEqual(l.minRaiseTo);
        expect(action.to).toBeLessThan(l.maxRaiseTo);
      }
    }
  });
});

function bjView(
  cards: string,
  dealerUp: string,
  legal: Partial<NonNullable<BlackjackView['legal']>> = {},
): BlackjackView {
  return {
    phase: 'playing',
    seats: [],
    limits,
    bets: {},
    bettingEndsAt: null,
    turnDeadline: null,
    dealer: [dealerUp, null],
    dealerTotal: null,
    players: [
      {
        id: 'npc',
        hands: [{ cards: cards.split(' '), total: 0, bet: 10, outcome: null, payout: 0 }],
      },
    ],
    turn: { playerId: 'npc', hand: 0 },
    legal: {
      playerId: 'npc',
      handIndex: 0,
      canHit: true,
      canStand: true,
      canDouble: true,
      canSplit: false,
      ...legal,
    },
    fairness: { commitment: null, seed: null },
  };
}

describe('blackjackDecision', () => {
  it('follows basic strategy for common hands', () => {
    expect(blackjackDecision(bjView('Ts 7d', '9h'), 'npc')).toBe('stand'); // hard 17
    expect(blackjackDecision(bjView('Ts 6d', 'Th'), 'npc')).toBe('hit'); // 16 vs 10
    expect(blackjackDecision(bjView('Ts 6d', '5h'), 'npc')).toBe('stand'); // 16 vs 5
    expect(blackjackDecision(bjView('6s 5d', '9h'), 'npc')).toBe('double'); // 11
    expect(blackjackDecision(bjView('6s 5d', '9h', { canDouble: false }), 'npc')).toBe('hit');
    expect(blackjackDecision(bjView('As 6d', 'Th'), 'npc')).toBe('hit'); // soft 17
    expect(blackjackDecision(bjView('8s 8d', 'Th', { canSplit: true }), 'npc')).toBe('split');
  });
});

describe('bet sizing', () => {
  it('keeps every bet within the limits and the NPC’s chips', () => {
    const random = rng();
    for (let i = 0; i < 300; i++) {
      const chips = 10 + Math.floor(random() * 300);
      const bj = blackjackBet(limits, chips, random);
      expect(bj).toBeGreaterThanOrEqual(10);
      expect(bj).toBeLessThanOrEqual(Math.min(500, chips));
      const bets = rouletteBets({ min: 1, max: 500 }, chips, random);
      expect(bets.length).toBeGreaterThan(0);
      expect(bets.reduce((s, b) => s + b.amount, 0)).toBeLessThanOrEqual(chips);
      expect(slotsBet({ min: 1, max: 50 }, chips, random)).toBeLessThanOrEqual(50);
    }
  });
});
