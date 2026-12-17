import { roulette, type RouletteView } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import {
  BOARD,
  FELT,
  addChip,
  feltRect,
  feltSpot,
  resultBanner,
  spotKey,
  totalOf,
  winningSpots,
  type FeltRect,
} from './rouletteLogic';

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

describe('the felt on the 3D table', () => {
  const inside = (a: FeltRect, b: FeltRect) =>
    a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  const overlap = (a: FeltRect, b: FeltRect) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it('has a place for every spot on the board, all on the canvas, none overlapping', () => {
    const canvas = { x: 0, y: 0, w: FELT.w, h: FELT.h };
    const rects = BOARD.map((c) => ({ key: spotKey(c.spot), r: feltRect(c.spot) }));
    for (const { key, r } of rects) expect(inside(r, canvas), key).toBe(true);
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++)
        expect(overlap(rects[i]!.r, rects[j]!.r), `${rects[i]!.key} ${rects[j]!.key}`).toBe(false);
  });

  it('lays the numbers out like the real thing: 1 bottom-left, 3 above it, 36 top-right', () => {
    const at = (n: number) => feltRect({ type: 'straight', number: n });
    expect(at(3).y).toBeLessThan(at(2).y);
    expect(at(2).y).toBeLessThan(at(1).y);
    expect(at(4).x).toBeGreaterThan(at(1).x);
    expect(at(36).x).toBeGreaterThan(at(33).x);
    // Column 1 lines up with 1, 4, 7...
    expect(feltRect({ type: 'column', index: 1 }).y).toBe(at(1).y);
  });

  it("puts players' stacks on a shared spot side by side, and on the felt", () => {
    const spot = { type: 'red' } as const;
    const stacks = [0, 1, 2, 3].map((slot) => feltSpot(spot, slot));
    for (let i = 0; i < stacks.length; i++)
      for (let j = i + 1; j < stacks.length; j++)
        expect(
          Math.hypot(stacks[i]!.x - stacks[j]!.x, stacks[i]!.z - stacks[j]!.z),
        ).toBeGreaterThan(0.07);
    for (const c of BOARD) {
      const p = feltSpot(c.spot, 0);
      expect(Math.abs(p.x - FELT.x)).toBeLessThan(FELT.width / 2);
      expect(Math.abs(p.z)).toBeLessThan(FELT.depth / 2);
    }
  });
});
