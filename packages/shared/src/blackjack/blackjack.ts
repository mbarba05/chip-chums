/**
 * Multiplayer blackjack against the house.
 *
 * Like the Hold'em engine this is a pure state machine: `startRound` deals
 * from a seeded shoe and `applyBlackjackAction` returns a new state.
 *
 * House rules (shown on the table felt in-game):
 * - 6-deck shoe, dealer stands on soft 17 (S17)
 * - blackjack pays 3:2 (rounded down to whole chips)
 * - the dealer peeks: a dealer blackjack ends the round at once
 * - double down on any first two cards
 * - split one pair per player (equal value, so K-Q can split); split aces
 *   get one card each, and 21 after a split counts as 21, not blackjack
 * - no insurance or surrender, to keep the table quick and friendly
 * - Perfect Pairs side bet (up to the main bet), on your first two cards:
 *   a mixed pair (red and black) pays 6:1, a colored pair (same color) 12:1,
 *   and a perfect pair (the same card twice, from the 6-deck shoe) 25:1.
 *   It's decided on the deal and paid when the round settles.
 */
import { createDeck, type Card } from '../core/cards';
import { createRng, shuffle } from '../core/rng';

export interface BlackjackConfig {
  decks: number;
  minBet: number;
  maxBet: number;
}

export const DEFAULT_BLACKJACK_CONFIG: BlackjackConfig = { decks: 6, minBet: 10, maxBet: 1000 };

export type HandOutcome = 'blackjack' | 'win' | 'push' | 'lose' | 'bust';

export interface BlackjackHand {
  cards: Card[];
  bet: number;
  doubled: boolean;
  fromSplit: boolean;
  /** No more cards can be taken (stood, busted, doubled, 21, or split aces). */
  done: boolean;
  outcome: HandOutcome | null;
  /** Chips returned when settled (stake included). */
  payout: number;
}

/** What a Perfect Pairs side bet can land. */
export type PairKind = 'mixed' | 'colored' | 'perfect';

/** Perfect Pairs pays this many to one. */
export const PAIR_PAYS: Record<PairKind, number> = { mixed: 6, colored: 12, perfect: 25 };

/** A Perfect Pairs side bet: decided on the deal, paid when the round settles. */
export interface PairsBet {
  bet: number;
  /** The pair the first two cards made, or null for none (the bet loses). */
  result: PairKind | null;
  /** Chips returned (stake included) once settled; 0 until then, or if it lost. */
  payout: number;
}

export interface BlackjackPlayer {
  readonly id: string;
  stack: number;
  hands: BlackjackHand[];
  /** The Perfect Pairs side bet, if they made one. */
  pairs: PairsBet | null;
}

export interface BlackjackState {
  readonly config: BlackjackConfig;
  players: BlackjackPlayer[];
  dealer: Card[];
  shoe: Card[];
  shoePos: number;
  /** Whose hand is being played, or null once the players are finished. */
  turn: { player: number; hand: number } | null;
  isComplete: boolean;
}

export type BlackjackAction = 'hit' | 'stand' | 'double' | 'split';

export interface BlackjackLegalActions {
  playerId: string;
  handIndex: number;
  canHit: boolean;
  canStand: boolean;
  canDouble: boolean;
  canSplit: boolean;
}

export class IllegalBlackjackActionError extends Error {
  override readonly name = 'IllegalBlackjackActionError';
}

export interface StartRoundOptions {
  /** `pairs`: an optional Perfect Pairs side bet, up to the main bet. */
  players: ReadonlyArray<{ id: string; stack: number; bet: number; pairs?: number }>;
  seed: string;
  config?: BlackjackConfig;
  /**
   * Use these cards (dealt from index 0) instead of shuffling from the seed.
   * Only for tests and replays; the server always deals from the seed.
   */
  shoeOverride?: Card[];
}

// ---------------------------------------------------------------------------
// card values

const cardValue = (c: Card) => (c.rank === 14 ? 11 : Math.min(c.rank, 10));

export interface HandTotal {
  total: number;
  /** True when an ace is still counted as 11. */
  soft: boolean;
}

export function handTotal(cards: readonly Card[]): HandTotal {
  let total = 0;
  let softAces = 0;
  for (const c of cards) {
    total += cardValue(c);
    if (c.rank === 14) softAces++;
  }
  while (total > 21 && softAces > 0) {
    total -= 10;
    softAces--;
  }
  return { total, soft: softAces > 0 };
}

/** The pair two cards make for Perfect Pairs, if any. */
export function pairKind(a: Card, b: Card): PairKind | null {
  if (a.rank !== b.rank) return null;
  if (a.suit === b.suit) return 'perfect';
  const red = (c: Card) => c.suit === 'd' || c.suit === 'h';
  return red(a) === red(b) ? 'colored' : 'mixed';
}

export function isNaturalBlackjack(hand: Pick<BlackjackHand, 'cards' | 'fromSplit'>): boolean {
  return hand.cards.length === 2 && !hand.fromSplit && handTotal(hand.cards).total === 21;
}

// ---------------------------------------------------------------------------
// round lifecycle

function draw(state: BlackjackState): Card {
  const card = state.shoe[state.shoePos++];
  if (!card) throw new Error('The shoe ran out of cards');
  return card;
}

export function startRound(options: StartRoundOptions): BlackjackState {
  const config = options.config ?? DEFAULT_BLACKJACK_CONFIG;
  const { players, seed } = options;
  if (players.length < 1 || players.length > 7) throw new Error('Blackjack seats 1 to 7 players');
  if (new Set(players.map((p) => p.id)).size !== players.length)
    throw new Error('Duplicate player id');
  for (const p of players) {
    if (!Number.isInteger(p.bet) || p.bet < config.minBet || p.bet > config.maxBet) {
      throw new Error(`Bets must be whole chips between ${config.minBet} and ${config.maxBet}`);
    }
    const pairs = p.pairs ?? 0;
    if (!Number.isInteger(pairs) || pairs < 0 || pairs > p.bet)
      throw new Error('A Perfect Pairs bet is whole chips, up to the main bet');
    if (p.bet + pairs > p.stack) throw new Error(`${p.id} cannot cover a bet of ${p.bet + pairs}`);
  }

  const fullShoe = Array.from({ length: config.decks }, createDeck).flat();
  const state: BlackjackState = {
    config,
    players: players.map((p) => ({
      id: p.id,
      stack: p.stack - p.bet - (p.pairs ?? 0),
      pairs: p.pairs ? { bet: p.pairs, result: null, payout: 0 } : null,
      hands: [
        {
          cards: [],
          bet: p.bet,
          doubled: false,
          fromSplit: false,
          done: false,
          outcome: null,
          payout: 0,
        },
      ],
    })),
    dealer: [],
    shoe: options.shoeOverride ? [...options.shoeOverride] : shuffle(fullShoe, createRng(seed)),
    shoePos: 0,
    turn: null,
    isComplete: false,
  };

  for (let round = 0; round < 2; round++) {
    for (const p of state.players) p.hands[0]!.cards.push(draw(state));
    state.dealer.push(draw(state));
  }
  // Perfect Pairs is decided on the deal (and paid when the round settles).
  for (const p of state.players) {
    if (!p.pairs) continue;
    const [a, b] = p.hands[0]!.cards as [Card, Card];
    p.pairs.result = pairKind(a, b);
  }

  // Dealer peek: a dealer blackjack ends the round before anyone acts.
  if (handTotal(state.dealer).total === 21) {
    settle(state);
    return state;
  }
  for (const p of state.players) {
    const hand = p.hands[0]!;
    if (isNaturalBlackjack(hand)) hand.done = true;
  }
  advanceTurn(state, { player: 0, hand: 0 });
  return state;
}

export function getBlackjackActions(state: BlackjackState): BlackjackLegalActions | null {
  if (state.isComplete || !state.turn) return null;
  const player = state.players[state.turn.player]!;
  const hand = player.hands[state.turn.hand]!;
  const firstTwo = hand.cards.length === 2;
  const [a, b] = hand.cards;
  return {
    playerId: player.id,
    handIndex: state.turn.hand,
    canHit: true,
    canStand: true,
    canDouble: firstTwo && player.stack >= hand.bet,
    canSplit:
      firstTwo &&
      player.hands.length === 1 &&
      player.stack >= hand.bet &&
      a !== undefined &&
      b !== undefined &&
      cardValue(a) === cardValue(b),
  };
}

export function applyBlackjackAction(
  prev: BlackjackState,
  playerId: string,
  action: BlackjackAction,
): BlackjackState {
  const legal = getBlackjackActions(prev);
  if (!legal) throw new IllegalBlackjackActionError('The round is over');
  if (legal.playerId !== playerId) throw new IllegalBlackjackActionError('It is not your turn');

  const state = structuredClone(prev);
  const turn = state.turn!;
  const player = state.players[turn.player]!;
  const hand = player.hands[turn.hand]!;

  switch (action) {
    case 'hit':
      hand.cards.push(draw(state));
      if (handTotal(hand.cards).total >= 21) hand.done = true;
      break;

    case 'stand':
      hand.done = true;
      break;

    case 'double':
      if (!legal.canDouble)
        throw new IllegalBlackjackActionError('You can only double on your first two cards');
      player.stack -= hand.bet;
      hand.bet *= 2;
      hand.doubled = true;
      hand.cards.push(draw(state));
      hand.done = true;
      break;

    case 'split': {
      if (!legal.canSplit) throw new IllegalBlackjackActionError('You can only split a pair once');
      const [first, second] = hand.cards as [Card, Card];
      player.stack -= hand.bet;
      const splitAces = first.rank === 14;
      const newHands: BlackjackHand[] = [first, second].map((card) => ({
        cards: [card, draw(state)],
        bet: hand.bet,
        doubled: false,
        fromSplit: true,
        done: false,
        outcome: null,
        payout: 0,
      }));
      for (const h of newHands) if (splitAces || handTotal(h.cards).total === 21) h.done = true;
      player.hands = newHands;
      break;
    }

    default:
      throw new IllegalBlackjackActionError(`Unknown action: ${String(action)}`);
  }

  advanceTurn(state, turn);
  return state;
}

/**
 * Point the turn at the first unfinished hand, searching from `from` onwards:
 * the current hand if it is still open, then this player's other hands, then
 * the following players. When none are left the dealer plays and we settle.
 */
function advanceTurn(state: BlackjackState, from: { player: number; hand: number }): void {
  for (let pi = from.player; pi < state.players.length; pi++) {
    const hands = state.players[pi]!.hands;
    for (let hi = pi === from.player ? from.hand : 0; hi < hands.length; hi++) {
      if (!hands[hi]!.done) {
        state.turn = { player: pi, hand: hi };
        return;
      }
    }
  }
  state.turn = null;
  playDealer(state);
  settle(state);
}

function playDealer(state: BlackjackState): void {
  const live = state.players.some((p) =>
    p.hands.some((h) => handTotal(h.cards).total <= 21 && !isNaturalBlackjack(h)),
  );
  if (!live) return; // everyone busted or has blackjack: the dealer doesn't draw
  while (handTotal(state.dealer).total < 17) state.dealer.push(draw(state));
}

function settle(state: BlackjackState): void {
  const dealer = handTotal(state.dealer).total;
  const dealerBlackjack = state.dealer.length === 2 && dealer === 21;

  for (const p of state.players) {
    if (p.pairs?.result) {
      p.pairs.payout = p.pairs.bet * (PAIR_PAYS[p.pairs.result] + 1);
      p.stack += p.pairs.payout;
    }
    for (const h of p.hands) {
      const total = handTotal(h.cards).total;
      let outcome: HandOutcome;
      if (isNaturalBlackjack(h)) outcome = dealerBlackjack ? 'push' : 'blackjack';
      else if (total > 21) outcome = 'bust';
      else if (dealerBlackjack) outcome = 'lose';
      else if (dealer > 21 || total > dealer) outcome = 'win';
      else if (total === dealer) outcome = 'push';
      else outcome = 'lose';

      h.outcome = outcome;
      h.done = true;
      h.payout =
        outcome === 'blackjack'
          ? h.bet + Math.floor(h.bet * 1.5)
          : outcome === 'win'
            ? h.bet * 2
            : outcome === 'push'
              ? h.bet
              : 0;
      p.stack += h.payout;
    }
  }
  state.turn = null;
  state.isComplete = true;
}
