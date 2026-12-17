/** Pure helpers for the blackjack screen (kept separate so they're easy to test). */
import type { BlackjackView } from '@chip-chums/shared';
import { fmt } from './tableKit';

type Hand = BlackjackView['players'][number]['hands'][number];

/** "Blackjack! +15", "Win +20", "Push", "Bust", "Lose". Profit is payout minus stake. */
export function handOutcomeText(hand: Hand): string {
  const profit = hand.payout - hand.bet;
  switch (hand.outcome) {
    case 'blackjack':
      return `Blackjack! +${fmt(profit)}`;
    case 'win':
      return `Win +${fmt(profit)}`;
    case 'push':
      return 'Push';
    case 'bust':
      return 'Bust';
    case 'lose':
      return 'Lose';
    default:
      return '';
  }
}

/** The banner for the viewer at the end of a round. */
export function roundBanner(view: BlackjackView, me: string): { text: string; win: boolean } {
  const mine = view.players.find((p) => p.id === me);
  const dealer =
    view.dealerTotal === null
      ? ''
      : view.dealerTotal > 21
        ? 'Dealer busts'
        : `Dealer has ${view.dealerTotal}`;
  if (!mine) return { text: dealer, win: false };
  // The side bets and insurance count too.
  const side = [mine.pairs, mine.threes, mine.insurance].reduce(
    (sum, b) => sum + (b ? b.payout - b.bet : 0),
    0,
  );
  const net = mine.hands.reduce((sum, h) => sum + h.payout - h.bet, 0) + side;
  const text =
    net > 0 ? `You win ${fmt(net)}!` : net < 0 ? `You lose ${fmt(-net)}` : 'You break even';
  return { text: dealer ? `${dealer} · ${text}` : text, win: net > 0 };
}

/** Status line while betting is open. */
export function bettingStatus(view: BlackjackView, me: string): string {
  const seated = view.seats.filter(Boolean).length;
  const bet = Object.keys(view.bets).length;
  if (view.bets[me] !== undefined) {
    return bet < seated ? `Waiting for ${seated - bet} more to bet…` : 'Dealing…';
  }
  return 'Place your bet';
}
