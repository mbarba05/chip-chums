import { describe, expect, it } from 'vitest';
import { createRng } from './rng';
import {
  PRIZE_ODDS,
  SCRATCH_PAYBACK,
  SCRATCH_TICKETS,
  drawPrize,
  gridPrize,
  scratchGrid,
  ticketAmounts,
} from './lottery';

describe('scratch-off tickets', () => {
  it('pays back a bit under three quarters, like a real lottery', () => {
    expect(SCRATCH_PAYBACK).toBeGreaterThan(0.65);
    expect(SCRATCH_PAYBACK).toBeLessThan(0.8);
    expect(PRIZE_ODDS.reduce((n, p) => n + p.chance, 0)).toBeLessThan(0.5);
  });

  it('draws prizes at about the stated odds', () => {
    const rng = createRng('lottery-odds');
    const n = 200_000;
    let paid = 0;
    let wins = 0;
    for (let i = 0; i < n; i++) {
      const prize = drawPrize(5, rng.next);
      paid += prize;
      if (prize) wins++;
    }
    expect(paid / (n * 5)).toBeCloseTo(SCRATCH_PAYBACK, 1);
    expect(wins / n).toBeCloseTo(
      PRIZE_ODDS.reduce((s, p) => s + p.chance, 0),
      2,
    );
  });

  it('lays out a grid that shows exactly the prize drawn', () => {
    const rng = createRng('lottery-grid');
    for (const ticket of Object.values(SCRATCH_TICKETS))
      for (const prize of [0, ...ticketAmounts(ticket.price)])
        for (let i = 0; i < 50; i++) {
          const grid = scratchGrid(ticket.price, prize, rng.next);
          expect(grid).toHaveLength(9);
          expect(gridPrize(grid)).toBe(prize);
          for (const a of grid) expect(ticketAmounts(ticket.price)).toContain(a);
        }
  });
});
