/**
 * What each game table sends to a player (`tableState` messages).
 *
 * Views are filtered per viewer by the server: you only ever see your own
 * hole cards, and the dealer's hidden card stays null until it's revealed.
 * Typing them here means the server and client can't disagree about the shape.
 * Cards are short strings like "Ah" or "Td"; null is a face-down card.
 */
import type {
  HandOutcome,
  BlackjackLegalActions,
  PairKind,
  ThreeKind,
} from '../blackjack/blackjack';
import type { Dice, Point, TableBet as CrapsTableBet } from '../craps/craps';
import type { HoldemConfig, LegalActions, Street } from '../poker/holdem';
import type { PocketColor, RouletteBet } from '../roulette/roulette';
import type { SlotResult } from '../slots/slots';
import type { WheelResult } from '../wheel/wheel';
import type { PlinkoResult } from '../plinko/plinko';
import type { HorseBet, RaceRun, Runner } from '../horses/horses';

export type CardText = string;

export interface SeatView {
  id: string;
  name: string | null;
  chips: number;
}

export interface Limits {
  min: number;
  max: number;
}

export interface HoldemPlayerView {
  id: string;
  stack: number;
  bet: number;
  committed: number;
  folded: boolean;
  allIn: boolean;
  hole: Array<CardText | null>;
}

interface HoldemTableBase {
  seats: Array<SeatView | null>;
  blinds: HoldemConfig;
  maxBuyIn: number;
  /** Server time the next hand deals, if one is scheduled. */
  nextHandAt: number | null;
}

/** Fewer than two players with chips: no hand running. */
export interface HoldemWaitingView extends HoldemTableBase {
  phase: 'waiting';
}

/** A hand in progress, or its showdown. */
export interface HoldemHandView extends HoldemTableBase {
  phase: 'playing' | 'result';
  handNumber: number;
  street: Street;
  board: CardText[];
  pot: number;
  currentBet: number;
  dealerId: string;
  toAct: string | null;
  turnDeadline: number | null;
  players: HoldemPlayerView[];
  /** Only set for the viewer whose turn it is. */
  legal: LegalActions | null;
  result: {
    payouts: Record<string, number>;
    wonWithoutShowdown: boolean;
    hands: Record<string, { name: string; cards: CardText[] }>;
  } | null;
  fairness: { commitment: string | null; seed: string | null };
}

export type HoldemView = HoldemWaitingView | HoldemHandView;

export interface BlackjackView {
  phase: 'betting' | 'playing' | 'result';
  seats: Array<SeatView | null>;
  limits: Limits;
  bets: Record<string, number>;
  /** Perfect Pairs side bets waiting for the deal (beside `bets`). */
  pairBets?: Record<string, number>;
  /** 21+3 side bets waiting for the deal. */
  threesBets?: Record<string, number>;
  /**
   * The dealer shows an ace and insurance is on offer: who still has to decide, and (for you,
   * if you're one of them) what it costs.
   */
  insurance?: { pending: string[]; cost: number | null } | null;
  bettingEndsAt: number | null;
  turnDeadline: number | null;
  dealer: Array<CardText | null>;
  dealerTotal: number | null;
  players: Array<{
    id: string;
    hands: Array<{
      cards: CardText[];
      total: number;
      bet: number;
      outcome: HandOutcome | null;
      payout: number;
    }>;
    /**
     * Their Perfect Pairs side bet: what pair they made (once both their cards are out), and
     * what it paid (once the round settles).
     */
    pairs?: { bet: number; result: PairKind | null; payout: number } | null;
    /** Their 21+3 side bet, the same way (with the dealer's up card). */
    threes?: { bet: number; result: ThreeKind | null; payout: number } | null;
    /** Insurance they took: what it cost, and what it paid (once settled). */
    insurance?: { bet: number; payout: number } | null;
  }>;
  turn: { playerId: string; hand: number } | null;
  legal: BlackjackLegalActions | null;
  fairness: { commitment: string | null; seed: string | null };
}

export interface RouletteView {
  phase: 'betting' | 'result';
  seats: Array<SeatView | null>;
  limits: Limits;
  spinAt: number | null;
  bets: Record<string, RouletteBet[]>;
  lastResult: {
    number: number;
    color: PocketColor;
    returned: Record<string, number>;
    seed: string;
    commitment: string;
  } | null;
  fairness: { commitment: string };
}

export interface CrapsView {
  /** 'rolling': the dice just landed (the result shows for a moment, no bets). */
  phase: 'betting' | 'rolling';
  seats: Array<SeatView | null>;
  limits: Limits;
  /** The table's point, or null on a come-out roll. */
  point: Point | null;
  /** Who throws the dice next (a seated player), or null if nobody's seated. */
  shooterId: string | null;
  /** When the dice are thrown if the shooter doesn't throw first (null: no bets yet). */
  rollAt: number | null;
  /** Everyone's bets on the table, including bets of players who stood up. */
  bets: Record<string, CrapsTableBet[]>;
  /** Players whose place, buy and hardway bets are working on come-out rolls. */
  working: Record<string, boolean>;
  lastRoll: {
    dice: Dice;
    /** The point before this roll. */
    point: Point | null;
    sevenOut: boolean;
    /** Chips returned and lost on this roll, per player (only players with a bet decided). */
    returned: Record<string, number>;
    lost: Record<string, number>;
    seed: string;
    commitment: string;
  } | null;
  fairness: { commitment: string };
}

export interface SlotsView {
  occupant: { id: string; name: string | null } | null;
  limits: Limits;
  lastResult: (SlotResult & { seed: string; commitment: string }) | null;
  fairness: { nextCommitment: string };
}

export interface WheelView {
  occupant: { id: string; name: string | null } | null;
  limits: Limits;
  lastResult: (WheelResult & { seed: string; commitment: string }) | null;
  fairness: { nextCommitment: string };
}

/** A drop on a plinko board, with the seed that decided it (and its commitment). */
export type PlinkoDrop = PlinkoResult & { seed: string; commitment: string };

export interface PlinkoView {
  occupant: { id: string; name: string | null } | null;
  limits: Limits;
  /** The latest drops, newest last: chips still falling are among them. */
  drops: PlinkoDrop[];
  fairness: { nextCommitment: string };
}

export interface HorsesView {
  /** The race on now (see horses.raceAt: its times all follow from the number). */
  race: number;
  /** Bets open; the horses are running; or they're home and paid. */
  phase: 'betting' | 'running' | 'result';
  field: Runner[];
  seats: Array<SeatView | null>;
  limits: Limits;
  /** Everyone's bets on this race. */
  bets: Record<string, HorseBet[]>;
  /** How the race goes: revealed as the gates open. */
  run: (RaceRun & { seed: string; commitment: string }) | null;
  /** Chips paid back per player, once the race is over. */
  returned: Record<string, number> | null;
  /** The last few winners, newest first. */
  winners: Array<{ race: number; name: string; pays: number }>;
  /** The commitment to this race's seed (published before betting). */
  fairness: { commitment: string };
}

/** A table's state, tagged by game so `switch (msg.game)` narrows `msg.state`. */
export type TableView =
  | { game: 'holdem'; state: HoldemView }
  | { game: 'blackjack'; state: BlackjackView }
  | { game: 'roulette'; state: RouletteView }
  | { game: 'slots'; state: SlotsView }
  | { game: 'craps'; state: CrapsView }
  | { game: 'wheel'; state: WheelView }
  | { game: 'plinko'; state: PlinkoView }
  | { game: 'horses'; state: HorsesView };

export interface TableViews {
  holdem: HoldemView;
  blackjack: BlackjackView;
  roulette: RouletteView;
  slots: SlotsView;
  craps: CrapsView;
  wheel: WheelView;
  plinko: PlinkoView;
  horses: HorsesView;
}
