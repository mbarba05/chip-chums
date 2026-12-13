import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import {
  callRoll,
  oddsProfit,
  placementError,
  resolveRoll,
  rollDice,
  type CrapsBet,
  type Dice,
  type Point,
  type TableBet,
} from './craps';

/** Every one of the 36 equally likely rolls. */
const ALL: Dice[] = [1, 2, 3, 4, 5, 6].flatMap((a) =>
  [1, 2, 3, 4, 5, 6].map((b) => [a, b] as Dice),
);

/**
 * Exact expected chips back for one bet, played until it's decided. A bet that
 * stays on the table carries on to the next roll; rolls that decide nothing
 * just repeat, so from any state only the deciding rolls matter.
 */
function expectedReturn(bet: TableBet, point: Point | null): number {
  let total = 0;
  for (const dice of ALL) {
    const r = resolveRoll([bet], point, dice);
    const o = r.outcomes[0]!;
    if (o.result !== 'stay') {
      total += o.returned;
      continue;
    }
    // Still on: settle it from the new state, counting only deciding rolls.
    const next = o.bet;
    const p = next.type === 'come' || next.type === 'dontCome' ? null : r.point;
    let won = 0;
    let decided = 0;
    for (const d of ALL) {
      const o2 = resolveRoll([next], p, d).outcomes[0]!;
      if (o2.result === 'stay') continue;
      decided++;
      won += o2.returned;
    }
    total += won / decided;
  }
  return total / 36;
}

describe('craps', () => {
  it('rolls two fair dice from the seed', () => {
    const counts = new Array(13).fill(0);
    const rng = createRng('craps-dice');
    for (let i = 0; i < 36_000; i++) {
      const [a, b] = rollDice(rng);
      expect(a).toBeGreaterThanOrEqual(1);
      expect(b).toBeLessThanOrEqual(6);
      counts[a + b]++;
    }
    expect(counts[7] / 36_000).toBeCloseTo(6 / 36, 2);
    expect(counts[2] / 36_000).toBeCloseTo(1 / 36, 2);
    expect(rollDice(createRng('same'))).toEqual(rollDice(createRng('same')));
  });

  it('wins the pass line on 7 or 11, loses on craps, and sets a point otherwise', () => {
    const pass: TableBet = { type: 'pass', amount: 10 };
    expect(resolveRoll([pass], null, [3, 4]).outcomes[0]).toMatchObject({
      result: 'win',
      returned: 20,
    });
    expect(resolveRoll([pass], null, [5, 6]).outcomes[0]!.result).toBe('win');
    for (const d of [
      [1, 1],
      [1, 2],
      [6, 6],
    ] as Dice[])
      expect(resolveRoll([pass], null, d).outcomes[0]!.result).toBe('lose');
    const r = resolveRoll([pass], null, [2, 4]);
    expect(r.point).toBe(6);
    expect(r.remaining).toEqual([pass]);
    // Then: the point wins, a 7 loses and passes the dice.
    expect(resolveRoll([pass], 6, [3, 3]).outcomes[0]!.result).toBe('win');
    expect(resolveRoll([pass], 6, [3, 3]).point).toBeNull();
    const out = resolveRoll([pass], 6, [3, 4]);
    expect(out.outcomes[0]!.result).toBe('lose');
    expect(out.sevenOut).toBe(true);
    expect(resolveRoll([pass], 6, [4, 4]).outcomes[0]!.result).toBe('stay');
  });

  it("plays don't pass the other way, pushing on 12", () => {
    const dp: TableBet = { type: 'dontPass', amount: 10 };
    expect(resolveRoll([dp], null, [1, 2]).outcomes[0]!.result).toBe('win');
    expect(resolveRoll([dp], null, [6, 6]).outcomes[0]).toMatchObject({
      result: 'push',
      returned: 10,
    });
    expect(resolveRoll([dp], null, [3, 4]).outcomes[0]!.result).toBe('lose');
    expect(resolveRoll([dp], 8, [3, 4]).outcomes[0]!.result).toBe('win');
    expect(resolveRoll([dp], 8, [4, 4]).outcomes[0]!.result).toBe('lose');
  });

  it('moves a come bet to its own point, then settles it there', () => {
    const come: TableBet = { type: 'come', amount: 10 };
    const r = resolveRoll([come], 6, [4, 5]); // 9: the table's point stays 6
    expect(r.point).toBe(6);
    expect(r.remaining).toEqual([{ type: 'come', amount: 10, point: 9 }]);
    const moved = r.remaining[0]!;
    expect(resolveRoll([moved], 6, [5, 4]).outcomes[0]!.result).toBe('win');
    expect(resolveRoll([moved], 6, [3, 4]).outcomes[0]!.result).toBe('lose');
    // A come bet's own come-out: 7 wins it even though it sevens out the pass line.
    expect(resolveRoll([come], 6, [3, 4]).outcomes[0]!.result).toBe('win');
  });

  it('pays the field on one roll: double on 2, triple on 12', () => {
    const field: TableBet = { type: 'field', amount: 10 };
    expect(resolveRoll([field], null, [1, 1]).outcomes[0]!.returned).toBe(30);
    expect(resolveRoll([field], null, [6, 6]).outcomes[0]!.returned).toBe(40);
    expect(resolveRoll([field], 5, [4, 5]).outcomes[0]!.returned).toBe(20);
    expect(resolveRoll([field], 5, [3, 4]).outcomes[0]!.result).toBe('lose');
    expect(resolveRoll([field], 5, [3, 3]).remaining).toEqual([]);
  });

  it('pays odds at true odds', () => {
    expect(oddsProfit('pass', 4, 10)).toBe(20);
    expect(oddsProfit('pass', 5, 10)).toBe(15);
    expect(oddsProfit('pass', 6, 10)).toBe(12);
    expect(oddsProfit('dontPass', 4, 10)).toBe(5);
    expect(oddsProfit('dontPass', 9, 30)).toBe(20);
    expect(oddsProfit('dontPass', 8, 30)).toBe(25);
    const odds: TableBet = { type: 'odds', on: 'pass', amount: 10 };
    expect(resolveRoll([odds], 4, [2, 2]).outcomes[0]!.returned).toBe(30);
    expect(resolveRoll([odds], 4, [3, 4]).outcomes[0]!.result).toBe('lose');
  });

  it('has the real house edges: pass 1.41%, don’t pass 1.36%, field 2.78%, odds 0%', () => {
    expect(1 - expectedReturn({ type: 'pass', amount: 1 }, null)).toBeCloseTo(7 / 495, 10);
    // Don't pass: 1.36% of what's bet (12 is a push, so it's 1.40% of decided bets).
    expect(1 - expectedReturn({ type: 'dontPass', amount: 1 }, null)).toBeCloseTo(27 / 1980, 10);
    expect(1 - expectedReturn({ type: 'come', amount: 1 }, 6)).toBeCloseTo(7 / 495, 10);
    expect(1 - expectedReturn({ type: 'field', amount: 1 }, null)).toBeCloseTo(1 / 36, 10);
    for (const point of [4, 5, 6, 8, 9, 10] as Point[])
      for (const on of ['pass', 'dontPass'] as const)
        expect(
          expectedReturn({ type: 'odds', on, amount: 30 }, point),
          `${on} ${point}`,
        ).toBeCloseTo(30, 10);
  });

  it('only takes bets that make sense right now', () => {
    const pass: CrapsBet = { type: 'pass', amount: 10 };
    expect(placementError(pass, null, [])).toBeNull();
    expect(placementError(pass, 6, [])).toMatch(/come-out/);
    expect(placementError({ type: 'come', amount: 10 }, null, [])).toMatch(/point/);
    expect(placementError({ type: 'come', amount: 10 }, 6, [])).toBeNull();
    expect(placementError({ type: 'field', amount: 10 }, null, [])).toBeNull();
    expect(placementError({ type: 'field', amount: 0 }, null, [])).toMatch(/positive/);
    const odds: CrapsBet = { type: 'odds', on: 'pass', amount: 30 };
    expect(placementError(odds, null, [{ ...pass }])).toMatch(/point/);
    expect(placementError(odds, 6, [])).toMatch(/pass line/);
    expect(placementError(odds, 6, [pass])).toBeNull();
    expect(placementError({ ...odds, amount: 31 }, 6, [pass])).toMatch(/3×/);
    expect(placementError({ ...odds, amount: 10 }, 6, [pass, odds])).toMatch(/3×/);
  });

  it('calls the roll like a stickman', () => {
    expect(callRoll([5, 6], null)).toMatch(/Yo-leven/);
    expect(callRoll([1, 1], null)).toMatch(/Snake eyes/);
    expect(callRoll([2, 4], null)).toBe('The point is 6!');
    expect(callRoll([3, 4], 6)).toBe('Seven out!');
    expect(callRoll([3, 3], 6)).toMatch(/point is made/);
    expect(callRoll([4, 4], 6)).toBe('8 the hard way!');
  });
});
