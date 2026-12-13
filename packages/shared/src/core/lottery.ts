/**
 * Scratch-off lottery tickets, sold at the Corner Mart's register for cash.
 *
 * Each ticket has nine amounts under the silver: three of the same amount
 * wins that amount. The prize is decided first (from PRIZE_ODDS, which pays
 * back about 73% like a real lottery), then a grid is laid out to match it:
 * a winning grid has its amount exactly three times and nothing else
 * three times; a losing grid has no amount more than twice.
 */

export const SCRATCH_TICKET_IDS = ['paws', 'gold', 'diamond'] as const;
export type ScratchTicketId = (typeof SCRATCH_TICKET_IDS)[number];

export interface ScratchTicket {
  id: ScratchTicketId;
  name: string;
  price: number;
  /** The card's colors: background and accent. */
  color: string;
  accent: string;
  icon: string;
}

export const SCRATCH_TICKETS: Record<ScratchTicketId, ScratchTicket> = {
  paws: {
    id: 'paws',
    name: 'Lucky Paws',
    price: 2,
    color: '#7be08a',
    accent: '#2f7a50',
    icon: '🐾',
  },
  gold: {
    id: 'gold',
    name: 'Gold Rush',
    price: 5,
    color: '#ffd84d',
    accent: '#b5651d',
    icon: '💰',
  },
  diamond: {
    id: 'diamond',
    name: 'Diamond Den',
    price: 20,
    color: '#6fd3ff',
    accent: '#3a4f9a',
    icon: '💎',
  },
};

/** Prizes as multiples of the ticket's price, and the chance of each (the rest lose). */
export const PRIZE_ODDS: ReadonlyArray<{ times: number; chance: number }> = [
  { times: 1, chance: 0.15 },
  { times: 2, chance: 0.08 },
  { times: 5, chance: 0.03 },
  { times: 10, chance: 0.012 },
  { times: 50, chance: 0.002 },
  { times: 500, chance: 0.0001 },
];

/** What a ticket pays back on average, per cash spent. */
export const SCRATCH_PAYBACK = PRIZE_ODDS.reduce((sum, p) => sum + p.times * p.chance, 0);

/** The amounts that can show under the silver on a ticket of this price. */
export function ticketAmounts(price: number): number[] {
  return PRIZE_ODDS.map((p) => p.times * price);
}

/** Draw a ticket's prize (0: no win) with a random number in [0, 1). */
export function drawPrize(price: number, random: () => number): number {
  let r = random();
  for (const p of PRIZE_ODDS) {
    if (r < p.chance) return p.times * price;
    r -= p.chance;
  }
  return 0;
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Lay out the nine amounts for a ticket that pays `prize`. */
export function scratchGrid(price: number, prize: number, random: () => number): number[] {
  const amounts = ticketAmounts(price);
  // Every other amount at most twice, so nothing else makes three of a kind.
  const others = shuffled(
    amounts.filter((a) => a !== prize).flatMap((a) => [a, a]),
    random,
  );
  const cells = prize > 0 ? [prize, prize, prize, ...others.slice(0, 6)] : others.slice(0, 9);
  return shuffled(cells, random);
}

/** What a grid pays: the amount that shows three times, or 0. */
export function gridPrize(grid: readonly number[]): number {
  const counts = new Map<number, number>();
  for (const a of grid) counts.set(a, (counts.get(a) ?? 0) + 1);
  for (const [amount, n] of counts) if (n >= 3) return amount;
  return 0;
}

/** You can't hold more than this many unscratched tickets at once. */
export const MAX_UNSCRATCHED = 5;
