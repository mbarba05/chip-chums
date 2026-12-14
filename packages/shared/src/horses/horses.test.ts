import { describe, expect, it } from 'vitest';
import {
  BETTING_MS,
  RACE_CYCLE_MS,
  RACE_OVER_MS,
  RUN_MS,
  bookReturn,
  fieldFor,
  gatesOpenAt,
  progress,
  raceAt,
  runRace,
  settle,
} from './horses';

describe('Chip Downs', () => {
  it('runs races back to back on the clock', () => {
    expect(raceAt(3 * RACE_CYCLE_MS + 10)).toEqual({ race: 3, elapsed: 10 });
    expect(gatesOpenAt(3)).toBe(3 * RACE_CYCLE_MS + BETTING_MS);
    expect(BETTING_MS + RACE_OVER_MS).toBeLessThan(RACE_CYCLE_MS);
  });

  it('gives every race a public field of six, with odds that keep a small edge', () => {
    for (let race = 0; race < 300; race++) {
      const field = fieldFor(race);
      expect(field).toHaveLength(6);
      expect(new Set(field.map((r) => r.name)).size).toBe(6);
      expect(field.reduce((a, r) => a + r.chance, 0)).toBeCloseTo(1, 10);
      // Every horse is a fair-ish bet for the book: none pays more than its chance is worth.
      for (const r of field) expect(r.chance * r.pays, `${race} ${r.name}`).toBeLessThan(1);
      expect(bookReturn(field)).toBeGreaterThan(0.85);
      expect(bookReturn(field)).toBeLessThan(0.95);
    }
    expect(fieldFor(7)).toEqual(fieldFor(7));
  });

  it('wins about as often as the odds say', () => {
    const field = fieldFor(42);
    const wins = new Array(6).fill(0);
    const n = 20_000;
    for (let i = 0; i < n; i++) wins[runRace(`s${i}`, field).order[0]!]++;
    field.forEach((r, i) => expect(wins[i] / n).toBeCloseTo(r.chance, 1));
  });

  it('brings everyone home in their finishing order, each at their own pace', () => {
    const field = fieldFor(5);
    const run = runRace('a-race', field);
    expect([...run.order].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(run.times[run.order[0]!]).toBe(RUN_MS);
    for (let p = 1; p < 6; p++)
      expect(run.times[run.order[p]!]).toBeGreaterThan(run.times[run.order[p - 1]!]!);
    for (let r = 0; r < 6; r++) {
      expect(progress(run, r, 0)).toBe(0);
      expect(progress(run, r, run.times[r]!)).toBe(1);
      let last = 0;
      for (let ms = 0; ms <= RACE_OVER_MS; ms += 250) {
        const x = progress(run, r, ms);
        expect(x).toBeGreaterThanOrEqual(last);
        last = x;
      }
    }
    // When the winner crosses, nobody else has.
    for (const r of run.order.slice(1)) expect(progress(run, r, RUN_MS)).toBeLessThan(1);
    expect(runRace('a-race', field)).toEqual(run);
  });

  it('pays the winner’s odds, whole chips', () => {
    const field = fieldFor(9);
    const run = runRace('pay', field);
    const winner = run.order[0]!;
    expect(settle({ runner: winner, amount: 25 }, field, run)).toBe(
      Math.floor(25 * field[winner]!.pays + 1e-9),
    );
    expect(settle({ runner: run.order[1]!, amount: 25 }, field, run)).toBe(0);
  });
});
