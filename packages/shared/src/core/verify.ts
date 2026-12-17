/**
 * "Verify this hand": replay a finished round from its revealed seed.
 *
 * Checking SHA-256(seed) === commitment proves the seed was fixed before the
 * round. These functions go one step further and prove the seed actually
 * produced what everyone saw: the same cards in the same places, the same
 * pocket, the same reels. They run in the browser using the exact shuffle
 * code the server uses.
 */
import * as blackjack from '../blackjack/blackjack';
import { rollDice } from '../craps/craps';
import { POCKETS } from '../roulette/roulette';
import { spinReels } from '../slots/slots';
import { spinWheel } from '../wheel/wheel';
import { dropPath } from '../plinko/plinko';
import { fieldFor, runRace } from '../horses/horses';
import { cardToString, createDeck, parseCard } from './cards';
import { deckFromSeed } from './fairness';
import { createRng, shuffle } from './rng';

export interface ReplayResult {
  ok: boolean;
  /** What was checked, or what didn't match, in plain words. */
  details: string[];
}

const result = (problems: string[], checked: string): ReplayResult =>
  problems.length ? { ok: false, details: problems } : { ok: true, details: [checked] };

/**
 * Hold'em: hole cards go out one at a time starting left of the dealer, then
 * burn + flop, burn + turn, burn + river. Every card that was shown must be
 * exactly where that order puts it in the seeded deck.
 */
export function replayHoldem(input: {
  seed: string;
  /** Players in seat order for this hand, with any visible hole cards ("Ah", or null if hidden). */
  players: ReadonlyArray<{ id: string; hole: ReadonlyArray<string | null> }>;
  dealerId: string;
  board: readonly string[];
}): ReplayResult {
  const deck = deckFromSeed(input.seed).map(cardToString);
  const n = input.players.length;
  const dealer = input.players.findIndex((p) => p.id === input.dealerId);
  if (dealer === -1) return { ok: false, details: ['The dealer is not one of the players'] };
  const problems: string[] = [];
  let checked = 0;
  input.players.forEach((p, seat) => {
    const k = (seat - dealer + n - 1) % n; // 0 = first player dealt to (left of the dealer)
    p.hole.forEach((card, round) => {
      if (card === null) return;
      checked++;
      const expected = deck[round * n + k];
      if (card !== expected)
        problems.push(`Hole card ${round + 1} for a player was ${card}, the deck says ${expected}`);
    });
  });
  const boardIndex = [1, 2, 3, 5, 7].map((i) => 2 * n + i);
  input.board.forEach((card, i) => {
    checked++;
    const expected = deck[boardIndex[i]!];
    if (card !== expected)
      problems.push(`Board card ${i + 1} was ${card}, the deck says ${expected}`);
  });
  return result(problems, `All ${checked} visible cards match the deck shuffled from this seed`);
}

/**
 * Blackjack: once a round is over every card is face up, and together they
 * must be exactly the top cards of the shoe shuffled from the seed (the order
 * of hits depends on players' choices, so the check is "same cards").
 */
export function replayBlackjack(input: {
  seed: string;
  decks?: number;
  /** Every card dealt this round: all player hands and the dealer's. */
  cards: readonly string[];
}): ReplayResult {
  const decks = input.decks ?? blackjack.DEFAULT_BLACKJACK_CONFIG.decks;
  const shoe = shuffle(Array.from({ length: decks }, createDeck).flat(), createRng(input.seed));
  const top = shoe.slice(0, input.cards.length).map(cardToString).sort();
  const seen = input.cards.map((c) => cardToString(parseCard(c))).sort();
  const same = top.length === seen.length && top.every((c, i) => c === seen[i]);
  return same
    ? {
        ok: true,
        details: [`All ${seen.length} cards are the top of the shoe shuffled from this seed`],
      }
    : {
        ok: false,
        details: ['The cards dealt are not the top of the shoe shuffled from this seed'],
      };
}

/** Roulette: the seed's first draw picks the pocket. */
export function replayRoulette(input: { seed: string; number: number }): ReplayResult {
  const expected = createRng(input.seed).int(POCKETS);
  return result(
    expected === input.number
      ? []
      : [`The ball landed on ${input.number}, the seed says ${expected}`],
    `The seed lands the ball on ${expected}`,
  );
}

/** Craps: the seed's first two draws are the dice. */
export function replayCraps(input: {
  seed: string;
  dice: readonly [number, number];
}): ReplayResult {
  const [a, b] = rollDice(createRng(input.seed));
  const same = a === input.dice[0] && b === input.dice[1];
  return result(
    same ? [] : [`The dice showed ${input.dice.join(' and ')}, the seed says ${a} and ${b}`],
    `The seed rolls ${a} and ${b}`,
  );
}

/** Horse racing: the seed decides the whole finishing order of that race's field. */
export function replayHorses(input: {
  seed: string;
  race: number;
  order: readonly number[];
}): ReplayResult {
  const field = fieldFor(input.race);
  const expected = runRace(input.seed, field).order;
  const names = (order: readonly number[]) => order.map((i) => field[i]?.name ?? '?').join(', ');
  return result(
    expected.every((r, i) => r === input.order[i])
      ? []
      : [`The horses came in ${names(input.order)}; the seed says ${names(expected)}`],
    `The seed brings them home: ${names(expected)}`,
  );
}

/** The prize wheel: the seed picks the slice it stops on. */
export function replayWheel(input: { seed: string; slice: number }): ReplayResult {
  const expected = spinWheel(createRng(input.seed));
  return result(
    expected === input.slice
      ? []
      : [`The wheel stopped on slice ${input.slice}, the seed says ${expected}`],
    `The seed stops the wheel on slice ${expected}`,
  );
}

/** Slots: the seed picks each reel's stop position on the strip. */
export function replaySlots(input: { seed: string; stops: readonly number[] }): ReplayResult {
  const expected = spinReels(createRng(input.seed)).stops;
  const same = expected.every((s, i) => s === input.stops[i]);
  return result(
    same
      ? []
      : [`The reels stopped at ${input.stops.join(', ')}, the seed says ${expected.join(', ')}`],
    `The seed stops the reels at positions ${expected.join(', ')}`,
  );
}

/** Plinko: the seed decides every bounce on the way down, so the pocket too. */
export function replayPlinko(input: { seed: string; path: number[] }): ReplayResult {
  const expected = dropPath(createRng(input.seed));
  const same =
    expected.length === input.path.length && expected.every((b, i) => b === input.path[i]);
  const way = (p: number[]) => p.map((b) => (b ? 'R' : 'L')).join('');
  return result(
    same ? [] : [`The chip went ${way(input.path)}, the seed says ${way(expected)}`],
    `The seed bounces the chip ${way(expected)}, into pocket ${expected.reduce((a, b) => a + b, 0) + 1}`,
  );
}
