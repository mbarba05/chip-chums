/**
 * The sportsbook screen's bookkeeping, kept apart from the DOM: the bet slip (one pick per
 * game; picking the other team swaps it), what it pays, and how the bets read.
 */
import {
  SPORTS_LIMITS,
  americanOdds,
  decimalOdds,
  describeBet,
  formatPrice,
  pickOf,
  potentialPayout,
  type SportsBet,
  type SportsGame,
  type SportsSide,
} from '@chip-chums/shared';

export interface SlipPick {
  gameId: string;
  side: SportsSide;
}

/** Pick a team: adds it, swaps the other team of that game out, or (picked again) drops it. */
export function togglePick(
  slip: readonly SlipPick[],
  gameId: string,
  side: SportsSide,
): SlipPick[] {
  const had = slip.find((p) => p.gameId === gameId);
  const rest = slip.filter((p) => p.gameId !== gameId);
  if (had?.side === side) return rest;
  if (!had && slip.length >= SPORTS_LIMITS.maxLegs) return [...slip];
  return [...rest, { gameId, side }];
}

/** The slip's picks still on the board (a game that kicked off drops out of the slip). */
export function liveSlip(slip: readonly SlipPick[], games: readonly SportsGame[]): SlipPick[] {
  return slip.filter((p) => games.some((g) => g.id === p.gameId));
}

/** The slip's price (one pick's own, or a parlay's combined) and what a stake pays back. */
export function slipQuote(
  slip: readonly SlipPick[],
  games: readonly SportsGame[],
  stake: number,
): { price: number; payout: number } | null {
  const prices = slip.flatMap((p) => {
    const g = games.find((x) => x.id === p.gameId);
    return g ? [pickOf(g, p.side).price] : [];
  });
  if (!prices.length) return null;
  const decimal = prices.reduce((m, p) => m * decimalOdds(p), 1);
  return {
    price: prices.length === 1 ? prices[0]! : americanOdds(decimal),
    payout: potentialPayout(stake, prices),
  };
}

const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** "Thu, Dec 17 · 8:15 PM" in the player's own time zone. */
export function kickoff(start: number): string {
  const d = new Date(start);
  return `${DAY.format(d)} · ${TIME.format(d)}`;
}

/** The team's nickname: "San Francisco 49ers" → "49ers". */
export function shortName(team: string): string {
  return team.split(' ').at(-1) ?? team;
}

/** How long ago, roughly: "just now", "12 min ago", "3 h ago". */
export function ago(at: number, now: number): string {
  const min = Math.round((now - at) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  return `${Math.round(min / 60)} h ago`;
}

const chips = (n: number) => n.toLocaleString('en-US');

/** One line about a settled bet, for the results pop-up. */
export function resultLine(bet: SportsBet): { icon: string; text: string } {
  const what = describeBet(bet);
  switch (bet.status) {
    case 'won':
      return {
        icon: '✅',
        text: `${what}: won ${chips(bet.payout)} chips (bet ${chips(bet.stake)})`,
      };
    case 'lost':
      return { icon: '❌', text: `${what}: lost ${chips(bet.stake)} chips` };
    case 'push':
      return { icon: '↩️', text: `${what}: a push, ${chips(bet.payout)} chips back` };
    case 'void':
      return { icon: '↩️', text: `${what}: called off, ${chips(bet.payout)} chips back` };
    default:
      return { icon: '⏳', text: `${what}: waiting on the game` };
  }
}

/** The pop-up's headline for a batch of results. */
export function resultsHeadline(bets: readonly SportsBet[]): string {
  const won = bets.filter((b) => b.status === 'won').reduce((s, b) => s + b.payout, 0);
  if (won > 0) return `Congrats! Your sports bets paid ${chips(won)} chips 🎉`;
  if (bets.every((b) => b.status === 'lost')) return 'Better luck next time 🏈';
  return 'Your sports bets are in';
}

export { formatPrice };
