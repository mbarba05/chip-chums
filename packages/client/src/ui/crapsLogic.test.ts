import type { CrapsView } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { betFor, describeBet, resultBanner, spotClosed, stakedOn } from './crapsLogic';

const base: CrapsView = {
  phase: 'betting',
  seats: [],
  limits: { min: 5, max: 500 },
  point: null,
  shooterId: 'me',
  rollAt: null,
  bets: {},
  lastRoll: null,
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
