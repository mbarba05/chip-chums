import { describe, expect, it } from 'vitest';
import { computePots, distributePots, type Contribution } from './pots';

const c = (playerId: string, amount: number, folded = false): Contribution => ({
  playerId,
  amount,
  folded,
});

describe('computePots', () => {
  it('makes a single pot when everyone put in the same', () => {
    expect(computePots([c('A', 100), c('B', 100), c('C', 100)])).toEqual([
      { amount: 300, eligible: ['A', 'B', 'C'] },
    ]);
  });

  it('builds a side pot when a short stack is all-in', () => {
    expect(computePots([c('A', 50), c('B', 100), c('C', 100)])).toEqual([
      { amount: 150, eligible: ['A', 'B', 'C'] },
      { amount: 100, eligible: ['B', 'C'] },
    ]);
  });

  it('handles three different all-in levels', () => {
    expect(computePots([c('A', 50), c('B', 100), c('C', 200)])).toEqual([
      { amount: 150, eligible: ['A', 'B', 'C'] },
      { amount: 100, eligible: ['B', 'C'] },
      // C's unmatched 100 forms a pot only C can win, i.e. it is returned.
      { amount: 100, eligible: ['C'] },
    ]);
  });

  it("keeps folded players' chips in the pot without making them eligible", () => {
    expect(computePots([c('A', 30, true), c('B', 100), c('C', 100)])).toEqual([
      { amount: 230, eligible: ['B', 'C'] },
    ]);
  });

  it('spreads a folded player’s chips across the layers they reached', () => {
    expect(computePots([c('A', 80, true), c('B', 50), c('C', 100)])).toEqual([
      { amount: 150, eligible: ['B', 'C'] },
      { amount: 80, eligible: ['C'] },
    ]);
  });

  it('conserves every chip', () => {
    const contributions = [c('A', 17), c('B', 250, true), c('C', 90), c('D', 300)];
    const total = contributions.reduce((s, x) => s + x.amount, 0);
    expect(computePots(contributions).reduce((s, p) => s + p.amount, 0)).toBe(total);
  });
});

describe('distributePots', () => {
  const order = ['A', 'B', 'C'];

  it('gives each pot to its best eligible hand', () => {
    const pots = computePots([c('A', 50), c('B', 100), c('C', 100)]);
    // A has the best hand but can only win the main pot.
    const { payouts } = distributePots(pots, { A: 3, B: 2, C: 1 }, order);
    expect(payouts).toEqual({ A: 150, B: 100 });
  });

  it('splits a tied pot evenly', () => {
    const { payouts } = distributePots(
      [{ amount: 200, eligible: ['A', 'B'] }],
      { A: 5, B: 5 },
      order,
    );
    expect(payouts).toEqual({ A: 100, B: 100 });
  });

  it('gives the odd chip to the first tied winner left of the dealer', () => {
    const { payouts, awards } = distributePots(
      [{ amount: 101, eligible: ['C', 'B'] }],
      { B: 9, C: 9 },
      order,
    );
    expect(payouts).toEqual({ B: 51, C: 50 });
    expect(awards[0]!.winners).toEqual(['B', 'C']);
  });

  it('splits three ways with remainder', () => {
    const { payouts } = distributePots(
      [{ amount: 100, eligible: ['A', 'B', 'C'] }],
      { A: 1, B: 1, C: 1 },
      order,
    );
    expect(payouts).toEqual({ A: 34, B: 33, C: 33 });
  });
});
