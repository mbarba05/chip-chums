import type { HoldemHandView, holdem } from '@chip-chums/shared';

type LegalActions = holdem.LegalActions;
import { describe, expect, it } from 'vitest';
import { cardParts } from './cards';
import { describeResult, raisePresets } from './holdemLogic';

const legal = (over: Partial<LegalActions> = {}): LegalActions => ({
  playerId: 'me',
  canCheck: false,
  canCall: true,
  callAmount: 10,
  canRaise: true,
  canAllIn: true,
  minRaiseTo: 20,
  maxRaiseTo: 1000,
  ...over,
});

describe('raisePresets', () => {
  it('sizes pot raises as call plus the pot after calling', () => {
    // Pot 30 (blinds 5/10 + a call), facing a bet of 10 with 10 to call.
    const presets = raisePresets(legal(), { pot: 30, currentBet: 10 });
    expect(presets.map((p) => [p.label, p.to])).toEqual([
      ['Min', 20],
      ['½ Pot', 30], // 10 + (30 + 10) / 2
      ['Pot', 50], // 10 + 40
      ['All-in', 1000],
    ]);
  });

  it('clamps to the legal range and drops duplicates', () => {
    const presets = raisePresets(legal({ minRaiseTo: 40, maxRaiseTo: 45 }), {
      pot: 15,
      currentBet: 10,
    });
    expect(presets.map((p) => p.to)).toEqual([40, 45]);
  });
});

describe('describeResult', () => {
  const base = { result: null } as unknown as HoldemHandView;
  const names = (id: string) => ({ a: 'Mango', b: 'Lulu' })[id] ?? id;

  it('names the winner and their hand', () => {
    const view = {
      ...base,
      result: {
        payouts: { a: 120, b: 0 },
        wonWithoutShowdown: false,
        hands: { a: { name: 'Two Pair', cards: [] }, b: { name: 'One Pair', cards: [] } },
      },
    };
    expect(describeResult(view, names)).toBe('Mango wins 120 with Two Pair');
  });

  it('leaves out the hand when everyone else folded', () => {
    const view = { ...base, result: { payouts: { b: 15 }, wonWithoutShowdown: true, hands: {} } };
    expect(describeResult(view, names)).toBe('Lulu wins 15');
  });

  it('lists every winner of a split pot', () => {
    const view = {
      ...base,
      result: {
        payouts: { a: 50, b: 50 },
        wonWithoutShowdown: false,
        hands: { a: { name: 'Straight', cards: [] }, b: { name: 'Straight', cards: [] } },
      },
    };
    expect(describeResult(view, names)).toBe(
      'Mango wins 50 with Straight · Lulu wins 50 with Straight',
    );
  });
});

describe('cardParts', () => {
  it('turns protocol cards into display parts', () => {
    expect(cardParts('Td')).toEqual({ rank: '10', suit: '♦', red: true });
    expect(cardParts('As')).toEqual({ rank: 'A', suit: '♠', red: false });
  });
});
