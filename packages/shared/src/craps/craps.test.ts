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
  spotOf,
  maxOdds,
  oddsBehind,
  removalError,
  type Point,
  type Prop,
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
    // 3-4-5x: 5x on a 6 (a 10-chip pass line takes up to 50 in odds)
    expect(placementError({ ...odds, amount: 50 }, 6, [pass])).toBeNull();
    expect(placementError({ ...odds, amount: 51 }, 6, [pass])).toMatch(/at most 50/);
    expect(placementError({ ...odds, amount: 30 }, 6, [pass, odds])).toMatch(/at most 50/);
  });

  it('calls the roll like a stickman', () => {
    expect(callRoll([5, 6], null)).toMatch(/Yo-leven/);
    expect(callRoll([1, 1], null)).toMatch(/Snake eyes/);
    expect(callRoll([2, 4], null)).toBe('The point is 6!');
    expect(callRoll([3, 4], 6)).toBe('Seven out!');
    expect(callRoll([3, 3], 6)).toMatch(/point is made/);
    expect(callRoll([4, 4], 6)).toBe('8 the hard way!');
  });

  /** Expected chips back per chip, over the rolls that decide a bet (the point held on). */
  function decidedReturn(bet: TableBet, point: Point | null): number {
    let back = 0;
    let decided = 0;
    for (const dice of ALL) {
      const o = resolveRoll([bet], point, dice).outcomes[0]!;
      if (o.result === 'stay') continue;
      decided++;
      // A win that stays up pays only its winnings; the stake is still there.
      back += o.stays ? o.returned + bet.amount : o.returned;
    }
    return back / decided / bet.amount;
  }

  it('pays place bets, hardways and one-roll bets at casino odds, with their real edges', () => {
    const edge = (bet: TableBet) => 1 - decidedReturn(bet, 6);
    // Place: 6/8 1.52%, 5/9 4%, 4/10 6.67%
    expect(edge({ type: 'place', number: 8, amount: 6 })).toBeCloseTo(1 / 66, 10);
    expect(edge({ type: 'place', number: 5, amount: 5 })).toBeCloseTo(0.04, 10);
    expect(edge({ type: 'place', number: 10, amount: 5 })).toBeCloseTo(1 / 15, 10);
    // Hardways: 6/8 9.09%, 4/10 11.11%
    expect(edge({ type: 'hard', number: 6, amount: 1 })).toBeCloseTo(1 / 11, 10);
    expect(edge({ type: 'hard', number: 10, amount: 1 })).toBeCloseTo(1 / 9, 10);
    // One roll: any 7 16.67%, any craps 11.11%, 2/12 13.89%, 3/11 11.11%, horn 12.5%, C&E 11.11%
    const prop = (p: Prop, amount = 4) => edge({ type: 'prop', prop: p, amount });
    expect(prop('any7')).toBeCloseTo(1 / 6, 10);
    expect(prop('anyCraps')).toBeCloseTo(1 / 9, 10);
    expect(prop('two')).toBeCloseTo(5 / 36, 10);
    expect(prop('twelve')).toBeCloseTo(5 / 36, 10);
    expect(prop('three')).toBeCloseTo(1 / 9, 10);
    expect(prop('yo')).toBeCloseTo(1 / 9, 10);
    expect(prop('horn')).toBeCloseTo(0.125, 10);
    expect(prop('ce')).toBeCloseTo(1 / 9, 10);
  });

  it('keeps place bets and hardways off on the come-out, and settles them after', () => {
    const place: TableBet = { type: 'place', number: 6, amount: 12 };
    const hard: TableBet = { type: 'hard', number: 8, amount: 10 };
    // Come-out 7: neither loses.
    expect(resolveRoll([place, hard], null, [3, 4]).remaining).toEqual([place, hard]);
    // A win pays 14 (7:6) and the 12 stays on the 6.
    expect(resolveRoll([place], 5, [2, 4]).outcomes[0]).toMatchObject({
      result: 'win',
      returned: 14,
      stays: true,
    });
    expect(resolveRoll([place], 5, [2, 4]).remaining).toEqual([place]);
    expect(resolveRoll([place], 5, [3, 4]).outcomes[0]!.result).toBe('lose');
    expect(resolveRoll([hard], 5, [4, 4]).outcomes[0]).toMatchObject({
      result: 'win',
      returned: 90,
      stays: true,
    });
    expect(resolveRoll([hard], 5, [2, 6]).outcomes[0]!.result).toBe('lose'); // easy 8
    expect(resolveRoll([hard], 5, [2, 3]).outcomes[0]!.result).toBe('stay');
  });

  it('loses only the hard 8 on an easy 8, with all four hardways up', () => {
    const hards = ([4, 6, 8, 10] as const).map((number): TableBet => ({
      type: 'hard',
      number,
      amount: 5,
    }));
    const r = resolveRoll(hards, 5, [5, 3]);
    expect(r.outcomes.map((o) => o.result)).toEqual(['stay', 'stay', 'lose', 'stay']);
    expect(r.remaining.map((b) => (b.type === 'hard' ? b.number : 0))).toEqual([4, 6, 10]);
    // A hard 8 wins 9:1 and stays up; the others ride on.
    const h = resolveRoll(hards, 5, [4, 4]);
    expect(h.outcomes[2]).toMatchObject({ result: 'win', returned: 45, stays: true });
    expect(h.remaining).toHaveLength(4);
    // A 7 takes them all.
    expect(resolveRoll(hards, 5, [3, 4]).remaining).toEqual([]);
    // On the come-out they're off, unless working.
    expect(resolveRoll(hards, null, [5, 3]).remaining).toHaveLength(4);
    expect(resolveRoll(hards, null, [5, 3], true).remaining).toHaveLength(3);
  });

  it('splits horn and C&E bets and only takes them in whole parts', () => {
    expect(
      resolveRoll([{ type: 'prop', prop: 'horn', amount: 8 }], null, [6, 6]).outcomes[0]!.returned,
    ).toBe(62);
    expect(
      resolveRoll([{ type: 'prop', prop: 'ce', amount: 10 }], null, [5, 6]).outcomes[0]!.returned,
    ).toBe(80);
    expect(
      resolveRoll([{ type: 'prop', prop: 'ce', amount: 10 }], null, [1, 2]).outcomes[0]!.returned,
    ).toBe(40);
    expect(resolveRoll([{ type: 'prop', prop: 'any7', amount: 10 }], 6, [2, 2]).remaining).toEqual(
      [],
    );
    expect(placementError({ type: 'prop', prop: 'horn', amount: 10 }, null, [])).toMatch(
      /multiple of 4/,
    );
    expect(placementError({ type: 'prop', prop: 'ce', amount: 5 }, null, [])).toMatch(/even/);
    expect(placementError({ type: 'place', number: 6, amount: 6 }, null, [])).toBeNull();
  });

  it('names the spot each bet sits on', () => {
    expect(spotOf({ type: 'place', number: 9, amount: 5 })).toBe('place9');
    expect(spotOf({ type: 'come', amount: 5, point: 4 })).toBe('come4');
    expect(spotOf({ type: 'odds', on: 'dontPass', amount: 5 })).toBe('odds-dontPass');
    expect(spotOf({ type: 'prop', prop: 'horn', amount: 8 })).toBe('horn');
  });

  it('allows 3-4-5x odds, and lays up to a 6x win', () => {
    expect(maxOdds('pass', 4, 10)).toBe(30);
    expect(maxOdds('pass', 9, 10)).toBe(40);
    expect(maxOdds('come', 8, 10)).toBe(50);
    // Laying: 60 on the 4 wins 30, 50 on the 5 wins 33, 72 on the 6 wins 60... 6x a 10 bet.
    expect(maxOdds('dontPass', 4, 10)).toBe(120);
    expect(oddsProfit('dontPass', 4, 120)).toBe(60);
    expect(oddsProfit('dontCome', 6, maxOdds('dontCome', 6, 10))).toBe(60);
  });

  it('has the real edges for buy, lay, big 6/8 and hop bets', () => {
    const edge = (bet: TableBet) => 1 - decidedReturn(bet, 6);
    // Buy and lay with the 5% commission taken only on wins
    expect(edge({ type: 'buy', number: 4, amount: 20 })).toBeCloseTo(1 / 60, 10);
    expect(edge({ type: 'buy', number: 9, amount: 20 })).toBeCloseTo(0.02, 10);
    expect(edge({ type: 'buy', number: 6, amount: 20 })).toBeCloseTo(1 / 44, 10);
    expect(edge({ type: 'lay', number: 10, amount: 40 })).toBeCloseTo(1 / 60, 10);
    expect(edge({ type: 'lay', number: 5, amount: 60 })).toBeCloseTo(0.02, 10);
    expect(edge({ type: 'lay', number: 8, amount: 120 })).toBeCloseTo(1 / 44, 10);
    expect(edge({ type: 'big', number: 8, amount: 5 })).toBeCloseTo(1 / 11, 10);
    expect(edge({ type: 'hop', dice: [3, 3], amount: 1 })).toBeCloseTo(5 / 36, 10);
    expect(edge({ type: 'hop', dice: [2, 5], amount: 1 })).toBeCloseTo(1 / 9, 10);
    expect(
      resolveRoll([{ type: 'hop', dice: [2, 5], amount: 2 }], 6, [5, 2]).outcomes[0]!.returned,
    ).toBe(32);
  });

  it('puts odds on come bets, off on the come-out unless working', () => {
    const come: TableBet = { type: 'come', amount: 10, point: 9 };
    const odds: TableBet = { type: 'odds', on: 'come', point: 9, amount: 20 };
    expect(
      placementError({ type: 'odds', on: 'come', point: 9, amount: 40 }, 6, [come]),
    ).toBeNull();
    expect(placementError({ type: 'odds', on: 'come', point: 5, amount: 10 }, 6, [come])).toMatch(
      /no come bet on 5/,
    );
    // Point on: odds pay true odds with the come bet
    expect(resolveRoll([come, odds], 6, [4, 5]).outcomes.map((o) => o.returned)).toEqual([20, 50]);
    // Come-out 7: the come bet loses, its odds come back
    expect(resolveRoll([come, odds], null, [3, 4]).outcomes.map((o) => o.result)).toEqual([
      'lose',
      'push',
    ]);
    // ...unless the player has them working
    expect(resolveRoll([come, odds], null, [3, 4], true).outcomes[1]!.result).toBe('lose');
    // Place bets work the same way
    const place: TableBet = { type: 'place', number: 6, amount: 12 };
    expect(resolveRoll([place], null, [3, 3]).outcomes[0]!.result).toBe('stay');
    expect(resolveRoll([place], null, [3, 3], true).outcomes[0]!.result).toBe('win');
    // Don't come odds always work; lay and big 6/8 too
    const dcOdds: TableBet = { type: 'odds', on: 'dontCome', point: 4, amount: 20 };
    expect(resolveRoll([dcOdds], null, [3, 4]).outcomes[0]).toMatchObject({
      result: 'win',
      returned: 30,
    });
    expect(
      resolveRoll([{ type: 'lay', number: 4, amount: 40 }], null, [3, 4]).outcomes[0]!.returned,
    ).toBe(19); // wins 19 and stays up
  });

  it('keeps winning number bets up, but settles one-roll bets every roll', () => {
    const bets: TableBet[] = [
      { type: 'place', number: 4, amount: 5 },
      { type: 'buy', number: 10, amount: 20 },
      { type: 'big', number: 8, amount: 10 },
      { type: 'field', amount: 5 },
      { type: 'prop', prop: 'anyCraps', amount: 5 },
    ];
    const four = resolveRoll(bets, 6, [1, 3]);
    expect(four.outcomes.map((o) => o.result)).toEqual(['win', 'stay', 'stay', 'win', 'lose']);
    // The place bet won and is still there; the field and any craps are gone.
    expect(four.remaining).toEqual([bets[0], bets[1], bets[2]]);
    const seven = resolveRoll(four.remaining, 6, [3, 4]);
    expect(seven.remaining).toEqual([]);
  });

  it('lets bets come down, except pass and come bets with a point', () => {
    expect(removalError({ type: 'pass', amount: 10 }, null)).toBeNull();
    expect(removalError({ type: 'pass', amount: 10 }, 6)).toMatch(/stays up/);
    expect(removalError({ type: 'come', amount: 10, point: 5 }, 6)).toMatch(/stays up/);
    expect(removalError({ type: 'dontPass', amount: 10 }, 6)).toBeNull();
    expect(removalError({ type: 'place', number: 8, amount: 12 }, 6)).toBeNull();
    const dc: TableBet = { type: 'dontCome', amount: 10, point: 4 };
    const mine: TableBet[] = [
      dc,
      { type: 'odds', on: 'dontCome', point: 4, amount: 20 },
      { type: 'odds', on: 'dontCome', point: 5, amount: 5 },
    ];
    expect(oddsBehind(dc, mine)).toEqual([mine[1]]);
    expect(spotOf(mine[1]!)).toBe('odds-dontCome4');
    expect(spotOf({ type: 'odds', on: 'pass', amount: 5 })).toBe('odds-pass');
  });
});
