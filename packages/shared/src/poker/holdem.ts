/**
 * No-limit Texas Hold'em hand engine.
 *
 * The engine is a pure state machine: `startHand` builds the initial state and
 * `applyAction` returns a NEW state for each player action (the input is never
 * mutated). It has no timers, sockets or randomness of its own; the deck comes
 * from a seed via the provably fair shuffle. The server owns the state and
 * calls these functions; the client can use `getLegalActions` to show only
 * valid buttons.
 *
 * Rules implemented:
 * - small/big blinds, including the heads-up rule (dealer posts the small
 *   blind and acts first before the flop, last after it)
 * - fold / check / call / raise / all-in with no-limit minimum-raise rules
 * - an all-in that is smaller than a full raise does NOT reopen raising for
 *   players who already acted (they may only call or fold)
 * - burn cards before the flop, turn and river
 * - automatic run-out of the board when no more betting is possible
 * - showdown with side pots, split pots and odd-chip assignment
 */
import type { Card } from '../core/cards';
import { deckFromSeed } from '../core/fairness';
import { evaluateHand, type HandValue } from './handEvaluator';
import { computePots, distributePots, type PotAward } from './pots';

export interface HoldemConfig {
  smallBlind: number;
  bigBlind: number;
}

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

export interface HoldemPlayer {
  readonly id: string;
  /** Chips behind (not yet bet). */
  stack: number;
  /** Chips put in on the current street. */
  bet: number;
  /** Chips put in over the whole hand (used for side pots). */
  committed: number;
  hole: Card[];
  folded: boolean;
  allIn: boolean;
  /** Has acted since the last full bet or raise on this street. */
  hasActed: boolean;
  /** Faced an incomplete all-in raise after acting: may only call or fold. */
  raiseLocked: boolean;
}

export interface HandResult {
  /** True if everyone else folded, so no cards were shown. */
  wonWithoutShowdown: boolean;
  /** Chips won per player. */
  payouts: Record<string, number>;
  awards: PotAward[];
  /** Best hand of each player who reached showdown. */
  hands: Record<string, HandValue>;
}

export interface HoldemState {
  readonly config: HoldemConfig;
  /** Players in seat order. */
  players: HoldemPlayer[];
  dealerIndex: number;
  smallBlindIndex: number;
  bigBlindIndex: number;
  deck: Card[];
  /** Index of the next undealt card in `deck`. */
  deckPos: number;
  board: Card[];
  street: Street;
  /** Index of the player whose turn it is, or null when no one can act. */
  toAct: number | null;
  /** Highest bet on this street that others must match. */
  currentBet: number;
  /** Size of the last full raise; the next raise must be at least this much more. */
  minRaise: number;
  isComplete: boolean;
  result: HandResult | null;
}

export type HoldemAction =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  | { type: 'raise'; to: number }
  | { type: 'allIn' };

export interface LegalActions {
  playerId: string;
  canCheck: boolean;
  canCall: boolean;
  /** Chips needed to call (capped at the player's stack). */
  callAmount: number;
  canRaise: boolean;
  /**
   * Going all-in is allowed unless it would be a raise while raising is closed
   * for this player (then they can only call or fold).
   */
  canAllIn: boolean;
  /** Smallest total bet a raise can make (an all-in may be smaller). */
  minRaiseTo: number;
  /** Largest total bet: everything the player has. */
  maxRaiseTo: number;
}

export class IllegalActionError extends Error {
  override readonly name = 'IllegalActionError';
}

export interface StartHandOptions {
  players: ReadonlyArray<{ id: string; stack: number }>;
  dealerIndex: number;
  config: HoldemConfig;
  /** Secret seed for the provably fair shuffle. */
  seed: string;
}

// ---------------------------------------------------------------------------
// helpers

const canAct = (p: HoldemPlayer) => !p.folded && !p.allIn;

function nextIndex(
  state: HoldemState,
  from: number,
  pred: (p: HoldemPlayer) => boolean,
): number | null {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const i = (from + step) % n;
    if (pred(state.players[i]!)) return i;
  }
  return null;
}

/** Move chips from a player's stack into their bet. */
function putIn(p: HoldemPlayer, amount: number): void {
  const chips = Math.min(amount, p.stack);
  p.stack -= chips;
  p.bet += chips;
  p.committed += chips;
  if (p.stack === 0) p.allIn = true;
}

function deal(state: HoldemState, count: number): Card[] {
  const cards = state.deck.slice(state.deckPos, state.deckPos + count);
  state.deckPos += count;
  return cards;
}

/** Seat order starting left of the dealer; decides who gets odd chips. */
function seatOrderFromDealer(state: HoldemState): string[] {
  const n = state.players.length;
  return Array.from({ length: n }, (_, k) => state.players[(state.dealerIndex + 1 + k) % n]!.id);
}

/** Next player who still owes action on this street, searching clockwise from `from`. */
function findNextActor(state: HoldemState, from: number): number | null {
  return nextIndex(state, from, (p) => canAct(p) && (!p.hasActed || p.bet < state.currentBet));
}

// ---------------------------------------------------------------------------
// hand lifecycle

export function startHand(options: StartHandOptions): HoldemState {
  const { players, dealerIndex, config, seed } = options;
  if (players.length < 2) throw new Error('Hold’em needs at least 2 players');
  if (players.length > 10) throw new Error('Hold’em supports at most 10 players');
  if (new Set(players.map((p) => p.id)).size !== players.length)
    throw new Error('Duplicate player id');
  if (players.some((p) => !Number.isInteger(p.stack) || p.stack <= 0)) {
    throw new Error('Every player needs a positive whole-chip stack');
  }
  if (!Number.isInteger(dealerIndex) || dealerIndex < 0 || dealerIndex >= players.length) {
    throw new Error('Invalid dealer index');
  }
  if (config.smallBlind <= 0 || config.bigBlind < config.smallBlind)
    throw new Error('Invalid blinds');

  const n = players.length;
  const smallBlindIndex = n === 2 ? dealerIndex : (dealerIndex + 1) % n;
  const bigBlindIndex = (smallBlindIndex + 1) % n;

  const state: HoldemState = {
    config: { ...config },
    players: players.map((p) => ({
      id: p.id,
      stack: p.stack,
      bet: 0,
      committed: 0,
      hole: [],
      folded: false,
      allIn: false,
      hasActed: false,
      raiseLocked: false,
    })),
    dealerIndex,
    smallBlindIndex,
    bigBlindIndex,
    deck: deckFromSeed(seed),
    deckPos: 0,
    board: [],
    street: 'preflop',
    toAct: null,
    currentBet: config.bigBlind,
    minRaise: config.bigBlind,
    isComplete: false,
    result: null,
  };

  putIn(state.players[smallBlindIndex]!, config.smallBlind);
  putIn(state.players[bigBlindIndex]!, config.bigBlind);

  // Deal two hole cards each, one at a time, starting left of the dealer.
  for (let round = 0; round < 2; round++) {
    for (let k = 1; k <= n; k++) state.players[(dealerIndex + k) % n]!.hole.push(...deal(state, 1));
  }

  // First to act preflop is left of the big blind (the dealer, heads-up).
  state.toAct = findNextActor(state, bigBlindIndex);
  if (state.toAct === null) endBettingRound(state); // everyone is all-in from the blinds
  return state;
}

export function getLegalActions(state: HoldemState): LegalActions | null {
  if (state.isComplete || state.toAct === null) return null;
  const p = state.players[state.toAct]!;
  const toCall = Math.max(0, state.currentBet - p.bet);
  const maxRaiseTo = p.bet + p.stack;
  return {
    playerId: p.id,
    canCheck: toCall === 0,
    canCall: toCall > 0,
    callAmount: Math.min(toCall, p.stack),
    canRaise: !p.raiseLocked && p.stack > toCall,
    canAllIn: !p.raiseLocked || p.stack <= toCall,
    minRaiseTo: Math.min(state.currentBet + state.minRaise, maxRaiseTo),
    maxRaiseTo,
  };
}

export function applyAction(
  prev: HoldemState,
  playerId: string,
  action: HoldemAction,
): HoldemState {
  if (prev.isComplete) throw new IllegalActionError('The hand is over');
  if (prev.toAct === null || prev.players[prev.toAct]!.id !== playerId) {
    throw new IllegalActionError('It is not your turn');
  }

  const state = structuredClone(prev);
  const index = state.toAct!;
  const p = state.players[index]!;
  const toCall = state.currentBet - p.bet;

  // An all-in is just a call or a raise for everything the player has.
  if (action.type === 'allIn') {
    const to = p.bet + p.stack;
    action = to <= state.currentBet ? { type: 'call' } : { type: 'raise', to };
  }

  switch (action.type) {
    case 'fold':
      p.folded = true;
      break;

    case 'check':
      if (toCall > 0) throw new IllegalActionError(`You must call ${toCall} or fold`);
      break;

    case 'call':
      if (toCall <= 0) throw new IllegalActionError('There is nothing to call; check instead');
      putIn(p, toCall);
      break;

    case 'raise': {
      const { to } = action;
      const maxTo = p.bet + p.stack;
      if (!Number.isInteger(to)) throw new IllegalActionError('Bets must be whole chips');
      if (p.raiseLocked) throw new IllegalActionError('Raising is closed for you; call or fold');
      if (to <= state.currentBet)
        throw new IllegalActionError(`A raise must be more than ${state.currentBet}`);
      if (to > maxTo) throw new IllegalActionError(`You only have ${maxTo} in total`);
      const raiseBy = to - state.currentBet;
      const isAllIn = to === maxTo;
      if (raiseBy < state.minRaise && !isAllIn) {
        throw new IllegalActionError(
          `The minimum raise is to ${state.currentBet + state.minRaise}`,
        );
      }
      putIn(p, to - p.bet);
      if (raiseBy >= state.minRaise) {
        // Full raise: everyone else must act again and may re-raise.
        state.minRaise = raiseBy;
        for (const other of state.players) {
          if (other !== p) {
            other.hasActed = false;
            other.raiseLocked = false;
          }
        }
      } else {
        // Incomplete all-in raise: players who already acted must respond,
        // but may only call or fold.
        for (const other of state.players)
          if (other !== p && other.hasActed) other.raiseLocked = true;
      }
      state.currentBet = to;
      break;
    }
  }
  p.hasActed = true;

  const remaining = state.players.filter((pl) => !pl.folded);
  if (remaining.length === 1) {
    awardUncontested(state, remaining[0]!);
    return state;
  }

  state.toAct = findNextActor(state, index);
  if (state.toAct === null) endBettingRound(state);
  return state;
}

// ---------------------------------------------------------------------------
// streets and showdown

function endBettingRound(state: HoldemState): void {
  for (;;) {
    for (const p of state.players) {
      p.bet = 0;
      p.hasActed = false;
      p.raiseLocked = false;
    }
    state.currentBet = 0;
    state.minRaise = state.config.bigBlind;

    if (state.street === 'river') return showdown(state);

    deal(state, 1); // burn
    if (state.street === 'preflop') {
      state.board.push(...deal(state, 3));
      state.street = 'flop';
    } else {
      state.board.push(...deal(state, 1));
      state.street = state.street === 'flop' ? 'turn' : 'river';
    }

    // Betting only happens if at least two players can still act.
    if (state.players.filter(canAct).length >= 2) {
      state.toAct = findNextActor(state, state.dealerIndex);
      if (state.toAct !== null) return;
    }
    state.toAct = null; // nobody can bet: keep dealing until showdown
  }
}

function showdown(state: HoldemState): void {
  const contenders = state.players.filter((p) => !p.folded);
  const hands: Record<string, HandValue> = {};
  const scores: Record<string, number> = {};
  for (const p of contenders) {
    const hand = evaluateHand([...p.hole, ...state.board]);
    hands[p.id] = hand;
    scores[p.id] = hand.score;
  }

  const pots = computePots(
    state.players.map((p) => ({ playerId: p.id, amount: p.committed, folded: p.folded })),
  );
  const { payouts, awards } = distributePots(pots, scores, seatOrderFromDealer(state));
  for (const p of state.players) p.stack += payouts[p.id] ?? 0;

  state.street = 'showdown';
  state.toAct = null;
  state.isComplete = true;
  state.result = { wonWithoutShowdown: false, payouts, awards, hands };
}

function awardUncontested(state: HoldemState, winner: HoldemPlayer): void {
  const total = state.players.reduce((sum, p) => sum + p.committed, 0);
  winner.stack += total;
  for (const p of state.players) p.bet = 0;
  state.toAct = null;
  state.isComplete = true;
  state.result = {
    wonWithoutShowdown: true,
    payouts: { [winner.id]: total },
    awards: [{ amount: total, winners: [winner.id] }],
    hands: {},
  };
}
