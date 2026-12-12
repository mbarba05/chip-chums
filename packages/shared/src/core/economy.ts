/**
 * The two in-game currencies and the rules for moving between them.
 *
 * - **Chips** are what you bet at the tables.
 * - **Cash** is in-game money (never real money). Today you start with some;
 *   later it is earned from jobs and spent in shops. The casino cashier
 *   trades one for the other.
 *
 * Both are play money only: neither can be bought with or cashed out for real
 * money. These values are shared so the client can show the same rules the
 * server enforces.
 */
export const ECONOMY = {
  startingChips: 1000,
  startingCash: 500,
  /** Free chips once per UTC day, on the first visit. */
  dailyBonusChips: 500,
  /** Chips you get for 1 cash at the cashier, and cash for 1 chip back. */
  chipsPerCash: 1,
  /** Largest single exchange at the cashier. */
  maxExchange: 100_000,
} as const;

export type ExchangeDirection = 'buyChips' | 'cashOut';

/** UTC day number for a timestamp: the daily bonus resets at midnight UTC. */
export function utcDay(ms: number): number {
  return Math.floor(ms / 86_400_000);
}

/** Wallet after exchanging `amount` (cash for buyChips, chips for cashOut), or an error. */
export function exchange(
  wallet: { chips: number; cash: number },
  direction: ExchangeDirection,
  amount: number,
): { chips: number; cash: number } | { error: string } {
  if (!Number.isInteger(amount) || amount <= 0) return { error: 'Pick a whole amount above zero' };
  if (amount > ECONOMY.maxExchange) {
    return {
      error: `The cashier handles at most ${ECONOMY.maxExchange.toLocaleString('en-US')} at a time`,
    };
  }
  if (direction === 'buyChips') {
    if (amount > wallet.cash) return { error: 'You don’t have that much cash' };
    return { chips: wallet.chips + amount * ECONOMY.chipsPerCash, cash: wallet.cash - amount };
  }
  if (amount > wallet.chips) return { error: 'You don’t have that many chips' };
  if (amount % ECONOMY.chipsPerCash !== 0) {
    return { error: `Cash out in multiples of ${ECONOMY.chipsPerCash} chips` };
  }
  return { chips: wallet.chips - amount, cash: wallet.cash + amount / ECONOMY.chipsPerCash };
}
