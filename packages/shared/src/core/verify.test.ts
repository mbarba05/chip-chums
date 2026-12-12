import { describe, expect, it } from 'vitest';
import * as blackjack from '../blackjack/blackjack';
import * as holdem from '../poker/holdem';
import * as slots from '../slots/slots';
import { cardToString } from './cards';
import { createRng } from './rng';
import { replayBlackjack, replayHoldem, replayRoulette, replaySlots } from './verify';

describe('replayHoldem', () => {
  // Play a real hand with the engine, checking down to showdown.
  function playHand(seed: string, n: number, dealerIndex: number) {
    let s = holdem.startHand({
      players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, stack: 1000 })),
      dealerIndex,
      config: { smallBlind: 5, bigBlind: 10 },
      seed,
    });
    while (!s.isComplete) {
      const legal = holdem.getLegalActions(s)!;
      s = holdem.applyAction(s, legal.playerId, { type: legal.canCheck ? 'check' : 'call' });
    }
    return {
      seed,
      players: s.players.map((p) => ({ id: p.id, hole: p.hole.map(cardToString) })),
      dealerId: s.players[dealerIndex]!.id,
      board: s.board.map(cardToString),
    };
  }

  it.each([
    [2, 0],
    [3, 2],
    [6, 4],
  ])('confirms a real %i-player hand (dealer %i)', (n, dealer) => {
    const hand = playHand(`seed-${n}`, n, dealer);
    const r = replayHoldem(hand);
    expect(r.ok).toBe(true);
    expect(r.details[0]).toContain(`${n * 2 + 5} visible cards`);
  });

  it('works when opponents’ cards are hidden', () => {
    const hand = playHand('hidden', 4, 1);
    hand.players.slice(1).forEach((p) => (p.hole = [null, null] as never));
    expect(replayHoldem(hand).ok).toBe(true);
  });

  it('catches a swapped card', () => {
    const hand = playHand('tamper', 3, 0);
    hand.board[2] = hand.board[2] === 'As' ? 'Kd' : 'As';
    const r = replayHoldem(hand);
    expect(r.ok).toBe(false);
    expect(r.details[0]).toMatch(/Board card 3/);
  });

  it('fails for the wrong seed', () => {
    expect(replayHoldem({ ...playHand('real', 2, 0), seed: 'fake' }).ok).toBe(false);
  });
});

describe('replayBlackjack', () => {
  function playRound(seed: string) {
    let s = blackjack.startRound({
      players: [
        { id: 'a', stack: 1000, bet: 10 },
        { id: 'b', stack: 1000, bet: 10 },
      ],
      seed,
    });
    while (!s.isComplete) {
      const legal = blackjack.getBlackjackActions(s)!;
      const total = blackjack.handTotal(
        s.players.find((p) => p.id === legal.playerId)!.hands[legal.handIndex]!.cards,
      ).total;
      s = blackjack.applyBlackjackAction(s, legal.playerId, total < 15 ? 'hit' : 'stand');
    }
    return [...s.players.flatMap((p) => p.hands.flatMap((h) => h.cards)), ...s.dealer].map(
      cardToString,
    );
  }

  it('confirms a real round and rejects tampering', () => {
    const cards = playRound('bj-seed');
    expect(replayBlackjack({ seed: 'bj-seed', cards }).ok).toBe(true);
    expect(replayBlackjack({ seed: 'other', cards }).ok).toBe(false);
    expect(replayBlackjack({ seed: 'bj-seed', cards: [...cards.slice(1), 'As'] }).ok).toBe(
      cards[0] === 'As',
    );
  });
});

describe('replayRoulette and replaySlots', () => {
  it('reproduces the spin', () => {
    const n = createRng('wheel').int(37);
    expect(replayRoulette({ seed: 'wheel', number: n }).ok).toBe(true);
    expect(replayRoulette({ seed: 'wheel', number: (n + 1) % 37 }).ok).toBe(false);

    const spin = slots.playSlots(10, createRng('reels'));
    expect(replaySlots({ seed: 'reels', stops: spin.stops }).ok).toBe(true);
    expect(replaySlots({ seed: 'reels', stops: [0, 0, 0] }).ok).toBe(
      spin.stops.every((s) => s === 0),
    );
  });
});
