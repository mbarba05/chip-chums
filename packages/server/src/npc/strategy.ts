/**
 * How NPC patrons decide what to do. Pure functions of what the NPC can see
 * (its filtered table view) plus a random source, so every decision is
 * unit-testable and NPCs can never peek at hidden cards.
 *
 * The goal is "plays sensibly, not perfectly": fun to play against, never
 * a stall, never an exploit.
 */
import {
  HandCategory,
  blackjack,
  evaluateHand,
  parseCard,
  type BlackjackView,
  type Card,
  type CrapsView,
  type craps,
  type HoldemHandView,
  type Limits,
  type holdem,
  type roulette,
} from '@chip-chums/shared';

export type Random = () => number;

const pick = <T>(items: readonly T[], random: Random): T =>
  items[Math.floor(random() * items.length)]!;

/** Round a bet down to a multiple of the table minimum, within the limits and the NPC's chips. */
export function roundBet(amount: number, limits: Limits, chips: number): number {
  const cap = Math.min(limits.max, chips);
  const stepped = Math.floor(amount / limits.min) * limits.min;
  return Math.max(limits.min, Math.min(cap, stepped));
}

// ---------------------------------------------------------------------------
// Hold'em

/** Rough 0–1 strength of two hole cards before the flop. */
export function preflopStrength(hole: readonly Card[]): number {
  const [a, b] = hole as [Card, Card];
  const hi = Math.max(a.rank, b.rank);
  const lo = Math.min(a.rank, b.rank);
  if (hi === lo) return 0.5 + (hi / 14) * 0.5; // pairs: 22 ≈ 0.57, AA = 1
  let s = ((hi + lo) / 28) * 0.62;
  if (a.suit === b.suit) s += 0.08;
  if (hi - lo <= 2) s += 0.05;
  if (hi === 14) s += 0.08;
  return Math.min(0.95, s);
}

const CATEGORY_STRENGTH: Record<HandCategory, number> = {
  [HandCategory.HighCard]: 0.12,
  [HandCategory.Pair]: 0.42,
  [HandCategory.TwoPair]: 0.64,
  [HandCategory.ThreeOfAKind]: 0.76,
  [HandCategory.Straight]: 0.84,
  [HandCategory.Flush]: 0.88,
  [HandCategory.FullHouse]: 0.94,
  [HandCategory.FourOfAKind]: 0.98,
  [HandCategory.StraightFlush]: 1,
};

/** 0–1 strength of the best hand after the flop, discounted when the board alone makes it. */
export function postflopStrength(hole: readonly Card[], board: readonly Card[]): number {
  const mine = evaluateHand([...hole, ...board]);
  let s = CATEGORY_STRENGTH[mine.category];
  if (board.length === 5 && evaluateHand(board).score === mine.score) return 0.15; // playing the board
  if (mine.category === HandCategory.Pair) {
    // A pair using a hole card beats a pair sitting on the board.
    const pairRank = mine.cards[0]!.rank;
    if (!hole.some((c) => c.rank === pairRank)) s = 0.2;
    else if (pairRank >= Math.max(...board.map((c) => c.rank))) s += 0.1; // top pair
  }
  return s;
}

/** Choose a legal Hold'em action. `view.legal` must be set (it's this NPC's turn). */
export function pokerDecision(
  view: HoldemHandView,
  me: string,
  random: Random,
): holdem.HoldemAction {
  const legal = view.legal!;
  const hole = view.players.find((p) => p.id === me)!.hole.map((c) => parseCard(c!));
  const board = view.board.map(parseCard);
  const strength =
    (board.length === 0 ? preflopStrength(hole) : postflopStrength(hole, board)) +
    (random() - 0.5) * 0.15;

  const raiseTo = (fraction: number): holdem.HoldemAction => {
    const to = Math.floor(view.currentBet + (view.pot + legal.callAmount) * fraction);
    const clamped = Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, to));
    return clamped >= legal.maxRaiseTo && legal.canAllIn
      ? { type: 'allIn' }
      : { type: 'raise', to: clamped };
  };

  if (legal.canCheck) {
    if (legal.canRaise && strength > 0.6 && random() < 0.45) return raiseTo(0.5 + random() * 0.4);
    if (legal.canRaise && random() < 0.05) return raiseTo(0.5); // the occasional bluff
    return { type: 'check' };
  }

  if (strength > 0.82 && legal.canRaise && random() < 0.5) return raiseTo(0.7);
  const potOdds = legal.callAmount / (view.pot + legal.callAmount);
  const cheap = legal.callAmount <= view.blinds.bigBlind;
  if (legal.canCall && (strength >= potOdds + 0.12 || (cheap && strength > 0.25)))
    return { type: 'call' };
  if (!legal.canCall && legal.canAllIn && strength > 0.7) return { type: 'allIn' }; // can only shove
  return { type: 'fold' };
}

// ---------------------------------------------------------------------------
// Blackjack

const cardValue = (c: Card) => (c.rank === 14 ? 11 : Math.min(10, c.rank));

/** A simplified basic strategy, the way a sensible casual player plays. */
export function blackjackDecision(view: BlackjackView, me: string): blackjack.BlackjackAction {
  const legal = view.legal!;
  const hand = view.players.find((p) => p.id === me)!.hands[legal.handIndex]!;
  const cards = hand.cards.map(parseCard);
  const { total, soft } = blackjack.handTotal(cards);
  const up = cardValue(parseCard(view.dealer[0]!));

  if (
    legal.canSplit &&
    cards[0]!.rank === cards[1]!.rank &&
    (cards[0]!.rank === 14 || cards[0]!.rank === 8)
  ) {
    return 'split';
  }
  if (legal.canDouble && !soft && (total === 11 || (total === 10 && up < 10))) return 'double';
  if (soft) return total <= 17 || (total === 18 && up >= 9) ? 'hit' : 'stand';
  if (total <= 11) return 'hit';
  if (total === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit';
  if (total <= 16) return up <= 6 ? 'stand' : 'hit';
  return 'stand';
}

/** Blackjack bet: one to three table minimums. */
export function blackjackBet(limits: Limits, chips: number, random: Random): number {
  return roundBet(limits.min * (1 + Math.floor(random() * 3)), limits, chips);
}

// ---------------------------------------------------------------------------
// Roulette and slots

const EVEN_MONEY = ['red', 'black', 'odd', 'even', 'low', 'high'] as const;

/** One or two bets, mostly on even-money outside bets, sometimes a lucky number. */
export function rouletteBets(
  limits: Limits,
  chips: number,
  random: Random,
): roulette.RouletteBet[] {
  const amount = () => roundBet(limits.min * (1 + Math.floor(random() * 5)), limits, chips);
  const bets: roulette.RouletteBet[] = [{ type: pick(EVEN_MONEY, random), amount: amount() }];
  if (random() < 0.35)
    bets.push({ type: 'straight', number: Math.floor(random() * 37), amount: limits.min });
  // Never stake more than the NPC owns.
  let total = 0;
  return bets.filter((b) => (total += b.amount) <= chips);
}

/**
 * Craps, played like most people do: a pass line bet on the come-out (now and
 * then don't pass), odds behind it once there's a point, and the odd field
 * bet for fun. Null when there's nothing to add right now.
 */
export function crapsBets(
  view: CrapsView,
  me: string,
  chips: number,
  random: Random,
): craps.CrapsBet[] | null {
  if (view.phase !== 'betting' || chips < view.limits.min) return null;
  const mine = view.bets[me] ?? [];
  const has = (type: craps.TableBet['type']) => mine.some((b) => b.type === type);
  const line = mine.find((b) => b.type === 'pass' || b.type === 'dontPass');
  const bets: craps.CrapsBet[] = [];
  if (view.point === null && !line) {
    const amount = roundBet(view.limits.min * (1 + Math.floor(random() * 3)), view.limits, chips);
    bets.push({ type: random() < 0.85 ? 'pass' : 'dontPass', amount });
  } else if (view.point !== null && line && !has('odds') && random() < 0.6) {
    // Odds in multiples of 5 get paid in whole chips at every point.
    const amount = Math.floor((line.amount * (1 + Math.floor(random() * 2))) / 5) * 5;
    const on = line.type === 'pass' ? 'pass' : 'dontPass';
    if (amount > 0) bets.push({ type: 'odds', on, amount });
  }
  if (!has('field') && random() < 0.12) bets.push({ type: 'field', amount: view.limits.min });
  // Once there's a point: now and then place the 6 or 8 (in 6s, so it pays 7:6 exactly),
  // a hardway, or a one-roll long shot.
  if (view.point !== null) {
    // Odds behind a come bet once it has moved to a number
    const come = mine.find(
      (b) =>
        (b.type === 'come' || b.type === 'dontCome') &&
        b.point &&
        !mine.some((o) => o.type === 'odds' && o.on === b.type && o.point === b.point),
    );
    if (come?.point && (come.type === 'come' || come.type === 'dontCome') && random() < 0.4)
      bets.push({ type: 'odds', on: come.type, point: come.point, amount: come.amount });
    else if (!mine.some((b) => b.type === 'come') && random() < 0.1)
      bets.push({ type: 'come', amount: view.limits.min });
    const unit = Math.ceil(view.limits.min / 6) * 6;
    const num = random() < 0.5 ? 6 : 8;
    if (!mine.some((b) => b.type === 'place') && random() < 0.15)
      bets.push({ type: 'place', number: num, amount: unit });
    if (!has('hard') && random() < 0.05)
      bets.push({ type: 'hard', number: num, amount: view.limits.min });
  }
  if (!has('prop') && random() < 0.04) {
    const unit = Math.ceil(view.limits.min / 4) * 4;
    bets.push(
      random() < 0.5
        ? { type: 'prop', prop: 'horn', amount: unit }
        : { type: 'prop', prop: 'any7', amount: view.limits.min },
    );
  }
  let total = 0;
  const affordable = bets.filter((b) => (total += b.amount) <= chips);
  return affordable.length ? affordable : null;
}

/** Slots bet: the machine minimum, occasionally double. */
export function slotsBet(limits: Limits, chips: number, random: Random): number {
  return roundBet(limits.min * (random() < 0.25 ? 2 : 1), limits, chips);
}
