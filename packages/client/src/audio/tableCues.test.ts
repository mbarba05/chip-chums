import type { HoldemHandView, TableView } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { tableCues } from './tableCues';

const player = (id: string, over: Partial<HoldemHandView['players'][number]> = {}) => ({
  id,
  stack: 100,
  bet: 0,
  committed: 0,
  folded: false,
  allIn: false,
  hole: [null, null],
  ...over,
});

const holdem = (over: Partial<HoldemHandView> = {}): TableView => ({
  game: 'holdem',
  state: {
    phase: 'playing',
    seats: [],
    blinds: { smallBlind: 1, bigBlind: 2 } as HoldemHandView['blinds'],
    maxBuyIn: 200,
    nextHandAt: null,
    handNumber: 1,
    street: 'preflop',
    board: [],
    pot: 3,
    currentBet: 2,
    dealerId: 'a',
    toAct: 'a',
    turnDeadline: null,
    players: [player('a'), player('me')],
    legal: null,
    result: null,
    fairness: { commitment: null, seed: null },
    ...over,
  } as HoldemHandView,
});

describe('tableCues', () => {
  it('hears a new hand, other players betting, checking and folding, and your turn', () => {
    expect(tableCues(null, holdem(), 'me')).toEqual([]);
    expect(tableCues(holdem({ handNumber: 0 }), holdem(), 'me')).toEqual(['shuffle']);
    expect(
      tableCues(
        holdem(),
        holdem({ toAct: 'me', players: [player('a', { committed: 4 }), player('me')] }),
        'me',
      ),
    ).toEqual(['chips', 'yourTurn']);
    expect(tableCues(holdem(), holdem({ toAct: 'me' }), 'me')).toEqual(['knock', 'yourTurn']);
    expect(
      tableCues(
        holdem(),
        holdem({ toAct: 'me', players: [player('a', { folded: true }), player('me')] }),
        'me',
      ),
    ).toEqual(['fold', 'yourTurn']);
  });

  it('leaves your own chips to the button sound', () => {
    const mine = holdem({ toAct: 'a', players: [player('a'), player('me', { committed: 4 })] });
    expect(tableCues(holdem({ toAct: 'me' }), mine, 'me')).toEqual([]);
  });

  it('rings the roulette bell when betting opens again', () => {
    const r = (phase: 'betting' | 'result', bets = {}): TableView =>
      ({
        game: 'roulette',
        state: { phase, seats: [], bets, lastResult: null },
      }) as unknown as TableView;
    expect(tableCues(r('result'), r('betting'), 'me')).toEqual(['bell']);
    expect(tableCues(r('betting'), r('betting', { b: [{ amount: 5 }] }), 'me')).toEqual(['chips']);
    expect(tableCues(r('betting'), r('betting', { me: [{ amount: 5 }] }), 'me')).toEqual([]);
  });
});
