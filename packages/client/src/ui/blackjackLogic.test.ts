import type { BlackjackView } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { bettingStatus, handOutcomeText, roundBanner } from './blackjackLogic';

const hand = (
  outcome: BlackjackView['players'][0]['hands'][0]['outcome'],
  bet: number,
  payout: number,
) => ({
  cards: ['Ah', 'Kd'],
  total: 21,
  bet,
  outcome,
  payout,
});

const view = (over: Partial<BlackjackView>): BlackjackView => ({
  phase: 'result',
  seats: [
    { id: 'a', name: 'Ann', chips: 100 },
    { id: 'b', name: 'Bo', chips: 100 },
  ],
  limits: { min: 10, max: 500 },
  bets: {},
  bettingEndsAt: null,
  turnDeadline: null,
  dealer: ['9s', '8h'],
  dealerTotal: 17,
  players: [],
  turn: null,
  legal: null,
  fairness: { commitment: 'c', seed: 's' },
  ...over,
});

describe('handOutcomeText', () => {
  it('shows profit, not the amount returned', () => {
    expect(handOutcomeText(hand('blackjack', 10, 25))).toBe('Blackjack! +15');
    expect(handOutcomeText(hand('win', 20, 40))).toBe('Win +20');
    expect(handOutcomeText(hand('push', 20, 20))).toBe('Push');
    expect(handOutcomeText(hand('bust', 20, 0))).toBe('Bust');
    expect(handOutcomeText(hand(null, 20, 0))).toBe('');
  });
});

describe('roundBanner', () => {
  it('nets split hands together', () => {
    const v = view({ players: [{ id: 'a', hands: [hand('win', 10, 20), hand('lose', 10, 0)] }] });
    expect(roundBanner(v, 'a')).toEqual({ text: 'Dealer has 17 · You break even', win: false });
  });

  it('celebrates a win and mentions a dealer bust', () => {
    const v = view({ dealerTotal: 24, players: [{ id: 'a', hands: [hand('win', 50, 100)] }] });
    expect(roundBanner(v, 'a')).toEqual({ text: 'Dealer busts · You win 50!', win: true });
  });

  it('counts the Perfect Pairs side bet in the result', () => {
    const lost = hand('lose', 10, 0);
    const pair = { bet: 5, result: 'colored' as const, payout: 65 };
    const v = view({ players: [{ id: 'a', hands: [lost], pairs: pair }] });
    expect(roundBanner(v, 'a')).toEqual({ text: 'Dealer has 17 · You win 50!', win: true });
    const miss = view({
      players: [{ id: 'a', hands: [lost], pairs: { bet: 5, result: null, payout: 0 } }],
    });
    expect(roundBanner(miss, 'a').text).toBe('Dealer has 17 · You lose 15');
  });

  it('works for a spectator', () => {
    expect(roundBanner(view({}), 'zed').text).toBe('Dealer has 17');
  });
});

describe('bettingStatus', () => {
  it('prompts, then waits for the others', () => {
    expect(bettingStatus(view({ phase: 'betting' }), 'a')).toBe('Place your bet');
    expect(bettingStatus(view({ phase: 'betting', bets: { a: 10 } }), 'a')).toBe(
      'Waiting for 1 more to bet…',
    );
  });
});
