import { roulette, type RouletteView } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { BOARD, addChip, resultBanner, spotKey, totalOf, winningSpots } from './rouletteLogic';

const limits = { min: 10, max: 100 };

describe('BOARD', () => {
  it('has every number once, plus 12 outside spots', () => {
    const numbers = BOARD.flatMap((c) => (c.spot.type === 'straight' ? [c.spot.number] : []));
    expect(numbers.sort((a, b) => a - b)).toEqual(Array.from({ length: 37 }, (_, i) => i));
    expect(BOARD.length).toBe(37 + 12);
    expect(new Set(BOARD.map((c) => spotKey(c.spot))).size).toBe(BOARD.length);
  });

  it('puts the "2 to 1" next to the row it pays for', () => {
    // Top row is 3, 6 … 36; its column bet must win on those numbers.
    const top = BOARD.find((c) => c.area.startsWith('1 /') && c.spot.type === 'column')!;
    expect(roulette.betWins({ ...top.spot, amount: 1 } as roulette.RouletteBet, 36)).toBe(true);
    const three = BOARD.find((c) => c.label === '3')!;
    expect(three.area.startsWith('1 /')).toBe(true);
    expect(three.color).toBe('red');
  });
});

describe('addChip', () => {
  it('merges chips on the same spot up to the table max', () => {
    let bets = addChip([], [], { type: 'red' }, 50, limits, 20) as roulette.RouletteBet[];
    bets = addChip(bets, [], { type: 'red' }, 50, limits, 20) as roulette.RouletteBet[];
    expect(bets).toEqual([{ type: 'red', amount: 100 }]);
    expect(addChip(bets, [], { type: 'red' }, 10, limits, 20)).toMatch(/table max/);
  });

  it('lifts a small chip to the minimum and caps the number of spots', () => {
    expect(addChip([], [], { type: 'straight', number: 7 }, 5, limits, 20)).toEqual([
      { type: 'straight', number: 7, amount: 10 },
    ]);
    const placed: roulette.RouletteBet[] = [{ type: 'odd', amount: 10 }];
    expect(addChip([], placed, { type: 'even' }, 10, limits, 1)).toMatch(/At most 1/);
  });

  it('sums stakes', () => {
    expect(
      totalOf([
        { type: 'odd', amount: 10 },
        { type: 'dozen', index: 2, amount: 25 },
      ]),
    ).toBe(35);
  });
});

describe('results', () => {
  it('highlights the number and every outside bet it wins', () => {
    const w = winningSpots(17);
    expect([...w].sort()).toEqual(['black', 'column2', 'dozen2', 'n17', 'odd', 'low'].sort());
    expect([...winningSpots(0)]).toEqual(['n0']);
  });

  it('describes the outcome for the viewer', () => {
    const view = {
      lastResult: { number: 17, color: 'black', returned: { a: 70 }, seed: 's', commitment: 'c' },
      bets: {
        a: [
          { type: 'straight', number: 17, amount: 2 },
          { type: 'red', amount: 8 },
        ],
        b: [{ type: 'red', amount: 10 }],
      },
    } as unknown as RouletteView;
    expect(resultBanner(view, 'a')).toMatchObject({ text: '17 Black · You win 60!', win: true });
    expect(resultBanner(view, 'b').text).toBe('17 Black · You lose 10');
    expect(resultBanner(view, 'c').text).toBe('17 Black');
  });
});
