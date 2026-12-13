import type { BlackjackView, HoldemView, RouletteView, TableView } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { dealerCue } from './dealers';

const holdem = (state: Partial<HoldemView> & { phase: HoldemView['phase'] }): TableView =>
  ({ game: 'holdem', state: { handNumber: 1, board: [], ...state } }) as unknown as TableView;
const blackjack = (phase: BlackjackView['phase'], cards = 0): TableView =>
  ({
    game: 'blackjack',
    state: {
      phase,
      dealer: Array.from({ length: Math.min(cards, 2) }, () => 'Ah'),
      players: [
        { id: 'a', hands: [{ cards: Array.from({ length: Math.max(0, cards - 2) }, () => 'Kd') }] },
      ],
    },
  }) as unknown as TableView;
const roulette = (phase: RouletteView['phase'], seed: string | null): TableView =>
  ({
    game: 'roulette',
    state: { phase, lastResult: seed ? { number: 7, seed } : null },
  }) as unknown as TableView;

describe('dealerCue', () => {
  it("deals a new Hold'em hand and each new street, and rakes in the pot at the end", () => {
    expect(dealerCue(holdem({ phase: 'waiting' }), holdem({ phase: 'playing' }))).toEqual({
      gesture: 'deal',
      line: 'Shuffle up and deal!',
    });
    const flop = holdem({ phase: 'playing', board: ['Ah', 'Kd', '2c'] });
    expect(dealerCue(holdem({ phase: 'playing' }), flop)).toEqual({ gesture: 'deal' });
    expect(dealerCue(flop, flop)).toBeNull(); // nothing changed: nothing to do
    expect(dealerCue(flop, holdem({ phase: 'result', board: ['Ah', 'Kd', '2c'] }))).toEqual({
      gesture: 'collect',
    });
  });

  it('calls for bets, deals each card, and collects at the end of a blackjack round', () => {
    expect(dealerCue(blackjack('result'), blackjack('betting'))).toEqual({
      line: 'Place your bets!',
    });
    expect(dealerCue(blackjack('betting'), blackjack('playing', 4))).toEqual({ gesture: 'deal' });
    expect(dealerCue(blackjack('playing', 4), blackjack('playing', 5))).toEqual({
      gesture: 'deal',
    });
    expect(dealerCue(blackjack('playing', 5), blackjack('result', 6))).toEqual({
      gesture: 'collect',
    });
  });

  it('turns over the hole card and says what the dealer has', () => {
    const hidden = {
      game: 'blackjack',
      state: { phase: 'playing', dealer: ['Ah', null], dealerTotal: null, players: [] },
    };
    const shown = {
      game: 'blackjack',
      state: { phase: 'playing', dealer: ['Ah', '6d'], dealerTotal: 17, players: [] },
    };
    expect(dealerCue(hidden as unknown as TableView, shown as unknown as TableView)).toEqual({
      gesture: 'deal',
      line: 'Dealer has 17',
    });
  });

  it('spins the roulette wheel for each new result, not when you first sit down', () => {
    expect(dealerCue(undefined, roulette('result', 'old'))).toBeNull();
    expect(dealerCue(roulette('betting', 'old'), roulette('result', 'new'))).toEqual({
      gesture: 'spin',
      line: 'No more bets!',
    });
    expect(dealerCue(roulette('result', 'new'), roulette('betting', 'new'))).toEqual({
      line: 'Place your bets!',
    });
  });
});
