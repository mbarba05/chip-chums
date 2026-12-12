import { describe, expect, it } from 'vitest';
import { cardToString } from '../core/cards';
import { createRng } from '../core/rng';
import {
  IllegalActionError,
  applyAction,
  getLegalActions,
  startHand,
  type HoldemAction,
  type HoldemState,
} from './holdem';

const config = { smallBlind: 1, bigBlind: 2 };

function table(stacks: number[], dealerIndex = 0, seed = 'test-seed'): HoldemState {
  const ids = ['A', 'B', 'C', 'D', 'E', 'F'];
  return startHand({
    players: stacks.map((stack, i) => ({ id: ids[i]!, stack })),
    dealerIndex,
    config,
    seed,
  });
}

/** Apply a list of [playerId, action] steps. */
function play(state: HoldemState, steps: Array<[string, HoldemAction]>): HoldemState {
  return steps.reduce((s, [id, action]) => applyAction(s, id, action), state);
}

const who = (s: HoldemState) => (s.toAct === null ? null : s.players[s.toAct]!.id);
const stacks = (s: HoldemState) => Object.fromEntries(s.players.map((p) => [p.id, p.stack]));
const totalChips = (s: HoldemState) => s.players.reduce((sum, p) => sum + p.stack + p.committed, 0);

describe('startHand', () => {
  it('posts blinds and deals two unique hole cards to everyone', () => {
    const s = table([100, 100, 100]);
    expect(s.players.map((p) => p.bet)).toEqual([0, 1, 2]);
    expect(s.players.map((p) => p.stack)).toEqual([100, 99, 98]);
    const dealt = s.players.flatMap((p) => p.hole.map(cardToString));
    expect(dealt).toHaveLength(6);
    expect(new Set(dealt).size).toBe(6);
  });

  it('starts preflop action left of the big blind', () => {
    expect(who(table([100, 100, 100, 100]))).toBe('D');
    expect(who(table([100, 100, 100]))).toBe('A'); // 3-handed: the dealer is "under the gun"
  });

  it('applies the heads-up blind rule', () => {
    const s = table([100, 100], 0);
    expect(s.smallBlindIndex).toBe(0); // dealer posts the small blind
    expect(s.bigBlindIndex).toBe(1);
    expect(who(s)).toBe('A'); // and acts first preflop
    const flop = play(s, [
      ['A', { type: 'call' }],
      ['B', { type: 'check' }],
    ]);
    expect(flop.street).toBe('flop');
    expect(who(flop)).toBe('B'); // but last after the flop
  });

  it('deals the same cards for the same seed', () => {
    const a = table([100, 100, 100], 0, 'same');
    const b = table([100, 100, 100], 0, 'same');
    expect(a.players.map((p) => p.hole)).toEqual(b.players.map((p) => p.hole));
  });

  it('rejects invalid tables', () => {
    expect(() => table([100])).toThrow();
    expect(() => table([100, 0])).toThrow();
    expect(() => table([100, 100], 5)).toThrow();
  });
});

describe('betting', () => {
  it('awards the blinds when everyone folds to the big blind', () => {
    const s = play(table([100, 100, 100]), [
      ['A', { type: 'fold' }],
      ['B', { type: 'fold' }],
    ]);
    expect(s.isComplete).toBe(true);
    expect(s.result?.wonWithoutShowdown).toBe(true);
    expect(stacks(s)).toEqual({ A: 100, B: 99, C: 101 });
  });

  it('gives the big blind the option to raise after limps', () => {
    const s = play(table([100, 100, 100]), [
      ['A', { type: 'call' }],
      ['B', { type: 'call' }],
    ]);
    expect(who(s)).toBe('C');
    expect(getLegalActions(s)).toMatchObject({ canCheck: true, canRaise: true, minRaiseTo: 4 });
  });

  it('checks down to a showdown, dealing 5 board cards after burns', () => {
    let s = play(table([100, 100, 100]), [
      ['A', { type: 'call' }],
      ['B', { type: 'call' }],
      ['C', { type: 'check' }],
    ]);
    for (const street of ['flop', 'turn', 'river'] as const) {
      expect(s.street).toBe(street);
      s = play(s, [
        ['B', { type: 'check' }],
        ['C', { type: 'check' }],
        ['A', { type: 'check' }],
      ]);
    }
    expect(s.street).toBe('showdown');
    expect(s.board).toHaveLength(5);
    // 6 hole cards + 3 burns + 5 board cards
    expect(s.deckPos).toBe(14);
    expect(s.board).toEqual([s.deck[7], s.deck[8], s.deck[9], s.deck[11], s.deck[13]]);
    expect(Object.keys(s.result!.hands).sort()).toEqual(['A', 'B', 'C']);
    expect(totalChips(s)).toBe(306); // committed 6 + stacks 300 after payout
  });

  it('enforces the minimum raise and re-opens action after a raise', () => {
    let s = table([100, 100, 100]);
    s = applyAction(s, 'A', { type: 'raise', to: 6 }); // raise by 4
    expect(() => applyAction(s, 'B', { type: 'raise', to: 9 })).toThrow(/minimum raise is to 10/);
    s = applyAction(s, 'B', { type: 'raise', to: 10 });
    s = applyAction(s, 'C', { type: 'fold' });
    expect(who(s)).toBe('A'); // A must respond to the re-raise
    expect(getLegalActions(s)).toMatchObject({ canCall: true, callAmount: 4, minRaiseTo: 14 });
  });

  it('rejects out-of-turn and invalid actions', () => {
    const s = table([100, 100, 100]);
    const illegal = (id: string, action: HoldemAction) =>
      expect(() => applyAction(s, id, action)).toThrow(IllegalActionError);
    illegal('B', { type: 'fold' }); // not B's turn
    illegal('A', { type: 'check' }); // facing the big blind
    illegal('A', { type: 'raise', to: 2 }); // not more than the current bet
    illegal('A', { type: 'raise', to: 500 }); // more than A has
    illegal('A', { type: 'raise', to: 4.5 }); // fractional chips
  });

  it('never mutates the previous state', () => {
    const s = table([100, 100, 100]);
    const snapshot = structuredClone(s);
    applyAction(s, 'A', { type: 'raise', to: 10 });
    expect(s).toEqual(snapshot);
  });

  it('refuses actions after the hand is over', () => {
    const s = play(table([100, 100]), [['A', { type: 'fold' }]]);
    expect(() => applyAction(s, 'B', { type: 'check' })).toThrow(/hand is over/);
  });
});

describe('all-ins and side pots', () => {
  it('runs out the board automatically when everyone is all-in', () => {
    const s = play(table([50, 100, 200]), [
      ['A', { type: 'allIn' }],
      ['B', { type: 'allIn' }],
      ['C', { type: 'call' }],
    ]);
    expect(s.isComplete).toBe(true);
    expect(s.board).toHaveLength(5);
    expect(totalChips(s) - s.players.reduce((n, p) => n + p.committed, 0)).toBe(350);
    // A can win at most 150 (the main pot); C always gets its unmatched 100 back.
    expect(s.result!.awards.map((a) => a.amount)).toEqual([150, 100]);
    expect(s.players.find((p) => p.id === 'A')!.stack).toBeLessThanOrEqual(150);
    expect(s.players.find((p) => p.id === 'C')!.stack).toBeGreaterThanOrEqual(100);
  });

  it('a short all-in raise does not re-open raising for players who already acted', () => {
    let s = table([100, 100, 7]);
    s = applyAction(s, 'A', { type: 'raise', to: 6 });
    s = applyAction(s, 'B', { type: 'call' });
    s = applyAction(s, 'C', { type: 'allIn' }); // to 7: only 1 more, less than a full raise of 4
    expect(who(s)).toBe('A');
    expect(getLegalActions(s)).toMatchObject({
      canCall: true,
      callAmount: 1,
      canRaise: false,
      canAllIn: false,
    });
    expect(() => applyAction(s, 'A', { type: 'raise', to: 20 })).toThrow(/Raising is closed/);
    s = play(s, [
      ['A', { type: 'call' }],
      ['B', { type: 'call' }],
    ]);
    expect(s.street).toBe('flop');
  });

  it('a big blind who cannot cover the blind is all-in', () => {
    const s = table([100, 100, 1]);
    expect(s.players[2]).toMatchObject({ bet: 1, allIn: true });
  });
});

describe('fuzz: random legal play', () => {
  it('always finishes and never creates or destroys chips (500 hands)', () => {
    const rng = createRng('fuzz');
    for (let hand = 0; hand < 500; hand++) {
      const n = 2 + rng.int(5);
      const startStacks = Array.from({ length: n }, () => 5 + rng.int(200));
      let s = table(startStacks, rng.int(n), `fuzz-${hand}`);
      const total = startStacks.reduce((a, b) => a + b, 0);

      for (let guard = 0; !s.isComplete; guard++) {
        expect(guard).toBeLessThan(200);
        const legal = getLegalActions(s)!;
        const options: HoldemAction[] = [{ type: 'fold' }];
        if (legal.canAllIn) options.push({ type: 'allIn' });
        if (legal.canCheck) options.push({ type: 'check' }, { type: 'check' });
        if (legal.canCall) options.push({ type: 'call' }, { type: 'call' });
        if (legal.canRaise) {
          const span = legal.maxRaiseTo - legal.minRaiseTo;
          options.push({ type: 'raise', to: legal.minRaiseTo + rng.int(span + 1) });
        }
        s = applyAction(s, legal.playerId, options[rng.int(options.length)]!);
      }

      expect(s.players.reduce((sum, p) => sum + p.stack, 0)).toBe(total);
      expect(s.players.every((p) => p.stack >= 0)).toBe(true);
    }
  });
});
