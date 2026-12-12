import { describe, expect, it } from 'vitest';
import { ECONOMY, exchange, utcDay } from './economy';

describe('exchange', () => {
  const wallet = { chips: 300, cash: 200 };

  it('buys chips with cash and cashes chips out, conserving value', () => {
    expect(exchange(wallet, 'buyChips', 150)).toEqual({ chips: 450, cash: 50 });
    expect(exchange(wallet, 'cashOut', 300)).toEqual({ chips: 0, cash: 500 });
    const there = exchange(wallet, 'buyChips', 200) as { chips: number; cash: number };
    expect(exchange(there, 'cashOut', 200 * ECONOMY.chipsPerCash)).toEqual(wallet);
  });

  it('refuses amounts you don’t have, fractions, zero and huge amounts', () => {
    expect(exchange(wallet, 'buyChips', 201)).toEqual({ error: 'You don’t have that much cash' });
    expect(exchange(wallet, 'cashOut', 301)).toEqual({ error: 'You don’t have that many chips' });
    for (const bad of [0, -5, 2.5, Number.NaN])
      expect(exchange(wallet, 'buyChips', bad)).toHaveProperty('error');
    expect(exchange({ chips: 1e9, cash: 1e9 }, 'buyChips', ECONOMY.maxExchange + 1)).toHaveProperty(
      'error',
    );
  });
});

describe('utcDay', () => {
  it('changes at midnight UTC', () => {
    const lateNight = Date.UTC(2026, 11, 11, 23, 59, 59);
    const justAfter = Date.UTC(2026, 11, 12, 0, 0, 1);
    expect(utcDay(justAfter) - utcDay(lateNight)).toBe(1);
    expect(utcDay(Date.UTC(2026, 11, 12, 0, 0, 0))).toBe(utcDay(Date.UTC(2026, 11, 12, 23, 0, 0)));
  });
});
