import { ECONOMY } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { describeTrade, maxAmount, parseAmount, presets, thanks } from './cashierLogic';

describe('cashier logic', () => {
  it('limits trades to what you have and the per-trade cap', () => {
    expect(maxAmount('buyChips', { chips: 50, cash: 300 })).toBe(300);
    expect(maxAmount('cashOut', { chips: 50, cash: 300 })).toBe(50);
    expect(maxAmount('cashOut', { chips: 10 ** 9, cash: 0 })).toBe(ECONOMY.maxExchange);
  });

  it('parses typed amounts forgivingly', () => {
    expect(parseAmount('1,500', 2000)).toBe(1500);
    expect(parseAmount('9999', 2000)).toBe(2000);
    expect(parseAmount('abc', 2000)).toBe(0);
    expect(parseAmount('12.7', 2000)).toBe(127); // digits only: no fractions of a chip
  });

  it('offers round presets below the max, plus all of it', () => {
    expect(presets(1200).map((p) => p.amount)).toEqual([100, 500, 1000, 1200]);
    expect(presets(80).map((p) => p.label)).toEqual(['All (80)']);
    expect(presets(0)).toEqual([]);
  });

  it('describes both sides of the trade', () => {
    expect(describeTrade('buyChips', 500)).toEqual({ give: '💵 500', get: '🪙 500' });
    expect(describeTrade('cashOut', 1200)).toEqual({ give: '🪙 1,200', get: '💵 1,200' });
    expect(thanks('buyChips', 500)).toMatch(/🪙 500 in chips/);
  });
});
