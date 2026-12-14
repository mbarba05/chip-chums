import type { CrapsView, craps } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import {
  SEAT_CHIP_COLORS,
  betFor,
  betSpot,
  pointBox,
  stackHeight,
  comeOddsRoom,
  describeBet,
  resultBanner,
  spotClosed,
  stakedOn,
} from './crapsLogic';

const base: CrapsView = {
  phase: 'betting',
  seats: [],
  limits: { min: 5, max: 500 },
  point: null,
  shooterId: 'me',
  rollAt: null,
  bets: {},
  lastRoll: null,
  working: {},
  fairness: { commitment: 'c' },
};

describe('craps screen', () => {
  it('opens the right spots on the come-out and once there is a point', () => {
    expect(spotClosed('pass', base, [])).toBeNull();
    expect(spotClosed('field', base, [])).toBeNull();
    expect(spotClosed('come', base, [])).toMatch(/point/);
    expect(spotClosed('odds', base, [])).toMatch(/point/);
    const on = { ...base, point: 6 as const };
    expect(spotClosed('pass', on, [])).toMatch(/come-out/);
    expect(spotClosed('come', on, [])).toBeNull();
    expect(spotClosed('odds', on, [])).toMatch(/line bet/);
    expect(spotClosed('odds', on, [{ type: 'pass', amount: 10 }])).toBeNull();
    expect(spotClosed('field', { ...base, phase: 'rolling' }, [])).toMatch(/settle/);
  });

  it('puts odds behind whichever line bet you have', () => {
    expect(betFor('odds', 20, [{ type: 'dontPass', amount: 10 }])).toEqual({
      type: 'odds',
      on: 'dontPass',
      amount: 20,
    });
    expect(betFor('odds', 20, [])).toBeNull();
    expect(betFor('field', 5, [])).toEqual({ type: 'field', amount: 5 });
  });

  it('rounds chips to amounts the split and 7:6 bets can pay exactly', () => {
    expect(betFor('horn', 5, [])).toEqual({ type: 'prop', prop: 'horn', amount: 4 });
    expect(betFor('horn', 25, [])).toEqual({ type: 'prop', prop: 'horn', amount: 24 });
    expect(betFor('ce', 5, [])).toEqual({ type: 'prop', prop: 'ce', amount: 4 });
    expect(betFor('place6', 5, [])).toEqual({ type: 'place', number: 6, amount: 6 });
    expect(betFor('place8', 25, [])).toEqual({ type: 'place', number: 8, amount: 24 });
    expect(betFor('place5', 25, [])).toEqual({ type: 'place', number: 5, amount: 25 });
    expect(betFor('hard10', 5, [])).toEqual({ type: 'hard', number: 10, amount: 5 });
  });

  it('opens place bets, hardways and long shots on any roll', () => {
    for (const key of ['place4', 'hard6', 'any7', 'horn', 'ce', 'twelve'])
      expect(spotClosed(key, base, []), key).toBeNull();
  });

  it('says how much odds a come bet can still take (3-4-5x)', () => {
    const come = { type: 'come' as const, amount: 10, point: 6 as const };
    expect(comeOddsRoom(come, [come])).toBe(50);
    expect(comeOddsRoom(come, [come, { type: 'odds', on: 'come', point: 6, amount: 20 }])).toBe(30);
    expect(comeOddsRoom({ type: 'come', amount: 10 }, [])).toBe(0);
  });

  it('sizes buy and lay bets so they pay in whole chips', () => {
    expect(betFor('lay4', 5, [])).toEqual({ type: 'lay', number: 4, amount: 6 });
    expect(betFor('lay6', 25, [])).toEqual({ type: 'lay', number: 6, amount: 30 });
    expect(betFor('buy9', 25, [])).toEqual({ type: 'buy', number: 9, amount: 26 });
    expect(describeBet({ type: 'hop', dice: [2, 5], amount: 1 })).toBe('Hop 2-5');
    expect(describeBet({ type: 'odds', on: 'come', point: 9, amount: 5 })).toBe('Odds (come on 9)');
  });

  it('describes and totals bets on the table', () => {
    const mine = [
      { type: 'come' as const, amount: 10, point: 9 as const },
      { type: 'come' as const, amount: 5 },
    ];
    expect(stakedOn(mine, 'come')).toBe(15);
    expect(describeBet(mine[0]!)).toBe('Come on 9');
    expect(describeBet({ type: 'odds', on: 'pass', amount: 5 })).toBe('Odds (pass)');
  });

  it('calls the roll and says how it went for you', () => {
    const roll = (returned: Record<string, number>, lost: Record<string, number>): CrapsView => ({
      ...base,
      phase: 'rolling',
      lastRoll: {
        dice: [5, 6],
        point: null,
        sevenOut: false,
        returned,
        lost,
        seed: 's',
        commitment: 'c',
      },
    });
    expect(resultBanner(roll({}, {}), 'me')).toMatchObject({
      win: false,
      text: expect.stringMatching(/Yo-leven/),
    });
    expect(resultBanner(roll({ me: 20 }, {}), 'me')).toMatchObject({ win: true, back: 20 });
    expect(resultBanner(roll({ me: 20 }, { me: 5 }), 'me').text).toMatch(/20 back · You lost 5/);
    expect(resultBanner(roll({ me: 0 }, { me: 10 }), 'me')).toMatchObject({ win: false });
  });
});

describe('chips on the felt', () => {
  const every: craps.TableBet[] = [
    { type: 'pass', amount: 10 },
    { type: 'dontPass', amount: 10 },
    { type: 'come', amount: 10 },
    { type: 'come', amount: 10, point: 9 },
    { type: 'dontCome', amount: 10 },
    { type: 'dontCome', amount: 10, point: 4 },
    { type: 'field', amount: 10 },
    { type: 'odds', on: 'pass', amount: 10 },
    { type: 'odds', on: 'dontPass', amount: 10 },
    { type: 'odds', on: 'come', point: 9, amount: 10 },
    { type: 'place', number: 6, amount: 12 },
    { type: 'buy', number: 10, amount: 20 },
    { type: 'lay', number: 4, amount: 40 },
    { type: 'big', number: 8, amount: 10 },
    { type: 'hard', number: 8, amount: 5 },
    { type: 'prop', prop: 'any7', amount: 5 },
    { type: 'hop', dice: [2, 3], amount: 5 },
  ];

  it('puts every kind of bet on the felt, for every seat', () => {
    for (const bet of every)
      for (let slot = 0; slot < 8; slot++) {
        const at = betSpot(bet, -2.6 + slot * 0.7, slot);
        expect(Math.abs(at.x), `${bet.type} slot ${slot}`).toBeLessThan(2.95);
        expect(Math.abs(at.z), `${bet.type} slot ${slot}`).toBeLessThan(1.25);
      }
  });

  it('puts number bets in their own box, players side by side', () => {
    const six = pointBox(6);
    const a = betSpot({ type: 'place', number: 6, amount: 12 }, 0, 0);
    const b = betSpot({ type: 'place', number: 6, amount: 12 }, 0, 1);
    expect(Math.abs(a.x - six.x)).toBeLessThan(0.33);
    // A chip is 0.187 across at the felt's size (0.26 × 0.72): neighbors don't overlap.
    expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(0.189);
    // A come bet that moved to its number sits in that number's box too.
    const come = betSpot({ type: 'come', amount: 10, point: 9 }, 0, 0);
    expect(Math.abs(come.x - pointBox(9).x)).toBeLessThan(0.33);
  });

  it('gives each seat its own color and keeps stacks short', () => {
    expect(new Set(SEAT_CHIP_COLORS).size).toBe(SEAT_CHIP_COLORS.length);
    expect(stackHeight(5)).toBe(1);
    expect(stackHeight(40)).toBeGreaterThan(stackHeight(10));
    expect(stackHeight(1_000_000)).toBe(6);
  });
});
