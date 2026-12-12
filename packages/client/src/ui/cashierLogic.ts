/** The arithmetic behind the cashier screen (kept pure so it's easy to test). */
import { ECONOMY, type ExchangeDirection } from '@chip-chums/shared';

/** The most the player can trade in this direction right now. */
export function maxAmount(
  direction: ExchangeDirection,
  wallet: { chips: number; cash: number },
): number {
  const have = direction === 'buyChips' ? wallet.cash : wallet.chips;
  return Math.min(have, ECONOMY.maxExchange);
}

/** Parse what the player typed into a whole amount between 0 and `max`. */
export function parseAmount(text: string, max: number): number {
  const n = Math.floor(Number(text.replace(/[^0-9]/g, '')));
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0;
}

/** Quick-pick buttons: round amounts below the max, plus "all of it". */
export function presets(max: number): Array<{ label: string; amount: number }> {
  const round = [100, 500, 1000, 5000].filter((a) => a < max).slice(-3);
  const fmt = (n: number) => n.toLocaleString('en-US');
  return [
    ...round.map((a) => ({ label: fmt(a), amount: a })),
    ...(max > 0 ? [{ label: `All (${fmt(max)})`, amount: max }] : []),
  ];
}

/** "You give 💵 500 · you get 🪙 500". */
export function describeTrade(
  direction: ExchangeDirection,
  amount: number,
): { give: string; get: string } {
  const fmt = (n: number) => n.toLocaleString('en-US');
  return direction === 'buyChips'
    ? { give: `💵 ${fmt(amount)}`, get: `🪙 ${fmt(amount * ECONOMY.chipsPerCash)}` }
    : { give: `🪙 ${fmt(amount)}`, get: `💵 ${fmt(Math.floor(amount / ECONOMY.chipsPerCash))}` };
}

/** What the attendant says after a trade. */
export function thanks(direction: ExchangeDirection, amount: number): string {
  const { get } = describeTrade(direction, amount);
  return direction === 'buyChips'
    ? `Here's ${get} in chips. Good luck out there!`
    : `Here's ${get} in cash. Come back soon!`;
}
