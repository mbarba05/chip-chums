import type { PlayerAccount } from '../accounts/account';
import {
  blackjack,
  cardToString,
  type TableAction,
  type BlackjackView,
  type TableView,
} from '@chip-chums/shared';
import type { Session } from '../session';
import { Table, illegal, newFairSeed, type FairSeed, type TableError } from './table';

export const BLACKJACK_TIMING = {
  /** Betting closes this long after the first bet (or as soon as everyone has bet). */
  bettingMs: 12_000,
  turnMs: 20_000,
  showResultMs: 5000,
  /** The dealer deals one card around the table this often. */
  dealMs: 450,
  /** A pause before the dealer flips the hole card, once the players are done. */
  flipMs: 800,
  /** Then each card the dealer draws. */
  drawMs: 850,
};

/** Everything a player has on the felt: their hands, side bets and insurance. */
function staked(p: blackjack.BlackjackPlayer): number {
  return (
    p.hands.reduce((sum, h) => sum + h.bet, 0) +
    (p.pairs?.bet ?? 0) +
    (p.threes?.bet ?? 0) +
    (p.insurance?.bet ?? 0)
  );
}

/** Everything a settled round paid a player (stakes included). */
function paidOut(p: blackjack.BlackjackPlayer): number {
  return (
    p.hands.reduce((sum, h) => sum + h.payout, 0) +
    (p.pairs?.payout ?? 0) +
    (p.threes?.payout ?? 0) +
    (p.insurance?.payout ?? 0)
  );
}

/**
 * Rounds cycle betting → playing → result. Bets are only taken from chips
 * when the round starts; standing up before then cancels your bet.
 *
 * The engine settles a round at once, but the table plays it out at a
 * dealer's pace, the same for everyone: the cards go round one at a time
 * (nobody can act until they're all out), and when the players are done the
 * dealer pauses, flips the hole card, then draws one card at a time. Only
 * then are the hands settled and the chips paid.
 */
export class BlackjackTable extends Table {
  private phase: 'betting' | 'playing' | 'result' = 'betting';
  private readonly bets = new Map<string, number>();
  /** Perfect Pairs side bets, beside the main bets. */
  private readonly pairBets = new Map<string, number>();
  /** 21+3 side bets. */
  private readonly threesBets = new Map<string, number>();
  private bettingEndsAt: number | null = null;
  private state: blackjack.BlackjackState | null = null;
  private roundPlayers: Session[] = [];
  private readonly left = new Set<string>();
  private fair: FairSeed | null = null;
  private turnDeadline: number | null = null;
  private nextRoundAt: number | null = null;
  /** When the opening deal is all out on the felt. */
  private dealtAt = 0;
  /** When the dealer flips the hole card (null until the players are done). */
  private flipAt: number | null = null;
  /** When the dealer's last card is down and the round is settled. */
  private settleAt: number | null = null;
  private settled = false;
  /** What the last published view showed, so a tick can tell when more is revealed. */
  private shown = '';

  protected override onSeatsChanged(): void {
    this.publish();
  }

  protected override onStand(session: Session): void {
    this.bets.delete(session.id);
    this.pairBets.delete(session.id);
    this.threesBets.delete(session.id);
    if (this.phase === 'playing' && this.roundPlayers.includes(session)) {
      this.left.add(session.id);
      this.afterChange();
    }
  }

  /** Bets on the felt during a round (the engine has already taken them from the stack). */
  override inPlay(account: PlayerAccount): number {
    if (this.phase !== 'playing' || !this.state || this.settled) return 0;
    const session = this.roundPlayers.find((s) => s.account === account);
    const p = session && this.state.players.find((x) => x.id === session.id);
    return p ? staked(p) : 0;
  }

  handleAction(session: Session, action: TableAction['action']): TableError | null {
    if (action.type === 'bet')
      return this.placeBet(
        session,
        action.amount,
        ('pairs' in action && action.pairs) || 0,
        ('threes' in action && action.threes) || 0,
      );
    if (this.phase !== 'playing' || !this.state) return illegal('Wait for the next round');
    if (this.now() < this.dealtAt) return illegal('Wait for your cards');
    try {
      this.state = blackjack.applyBlackjackAction(
        this.state,
        session.id,
        action.type as blackjack.BlackjackAction,
      );
    } catch (error) {
      if (error instanceof blackjack.IllegalBlackjackActionError) return illegal(error.message);
      throw error;
    }
    this.afterChange();
    return null;
  }

  private placeBet(
    session: Session,
    amount: number,
    pairs: number,
    threes: number,
  ): TableError | null {
    const { minBet, maxBet } = this.layout.stakes;
    if (this.phase !== 'betting') return illegal('Betting is closed for this round');
    if (amount < minBet || amount > maxBet) return illegal(`Bets are ${minBet} to ${maxBet} chips`);
    if (pairs > amount) return illegal('A Perfect Pairs bet can be up to your main bet');
    if (threes > amount) return illegal('A 21+3 bet can be up to your main bet');
    if (amount + pairs + threes > session.chips)
      return { code: 'insufficient_chips', message: 'You don’t have enough chips' };
    this.bets.set(session.id, amount);
    if (pairs > 0) this.pairBets.set(session.id, pairs);
    else this.pairBets.delete(session.id);
    if (threes > 0) this.threesBets.set(session.id, threes);
    else this.threesBets.delete(session.id);
    this.bettingEndsAt ??= this.now() + BLACKJACK_TIMING.bettingMs;
    if (this.seated.every((s) => this.bets.has(s.id))) this.startRound();
    else this.publish();
    return null;
  }

  update(now: number): void {
    if (this.phase === 'playing' && this.settleAt !== null && !this.settled && now >= this.settleAt)
      return this.settle();
    // More cards turned over since the last update: show everyone.
    if (this.phase === 'playing' && this.revealKey(now) !== this.shown) this.publish();
    if (this.phase === 'betting' && this.bettingEndsAt !== null && now >= this.bettingEndsAt) {
      this.startRound();
    } else if (
      this.phase === 'playing' &&
      this.turnDeadline !== null &&
      now >= this.turnDeadline &&
      this.state
    ) {
      // Time's up: anyone who hasn't answered the insurance offer turns it down; otherwise
      // the player whose turn it is stands.
      if (this.state.insurance) {
        for (const id of this.state.insurance.pending)
          this.state = blackjack.applyBlackjackAction(this.state, id, 'noInsurance');
        this.afterChange();
      } else {
        const legal = blackjack.getBlackjackActions(this.state);
        if (legal) {
          this.state = blackjack.applyBlackjackAction(this.state, legal.playerId, 'stand');
          this.afterChange();
        }
      }
    } else if (this.phase === 'result' && this.nextRoundAt !== null && now >= this.nextRoundAt) {
      this.phase = 'betting';
      this.state = null;
      this.bets.clear();
      this.pairBets.clear();
      this.threesBets.clear();
      this.bettingEndsAt = null;
      this.nextRoundAt = null;
      this.publish();
    }
  }

  private startRound(): void {
    this.bettingEndsAt = null;
    const players = this.seated.filter((s) => {
      const bet = this.bets.get(s.id);
      const sides = (this.pairBets.get(s.id) ?? 0) + (this.threesBets.get(s.id) ?? 0);
      return bet !== undefined && bet + sides <= s.chips;
    });
    if (players.length === 0) {
      this.bets.clear();
      this.pairBets.clear();
      this.threesBets.clear();
      this.publish();
      return;
    }
    this.fair = newFairSeed();
    this.left.clear();
    this.roundPlayers = players;
    this.state = blackjack.startRound({
      players: players.map((s) => ({
        id: s.id,
        stack: s.chips,
        bet: this.bets.get(s.id)!,
        ...(this.pairBets.has(s.id) ? { pairs: this.pairBets.get(s.id)! } : {}),
        ...(this.threesBets.has(s.id) ? { threes: this.threesBets.get(s.id)! } : {}),
      })),
      seed: this.fair.seed,
      config: { ...blackjack.DEFAULT_BLACKJACK_CONFIG, ...this.layout.stakes },
    });
    this.phase = 'playing';
    this.settled = false;
    this.flipAt = null;
    this.settleAt = null;
    // Two cards each, and two for the dealer, one at a time round the table.
    this.dealtAt = this.now() + (players.length + 1) * 2 * BLACKJACK_TIMING.dealMs;
    this.afterChange();
  }

  /** The round's done on the felt: pay out, show the results. */
  private settle(): void {
    const state = this.state!;
    this.settled = true;
    for (const p of state.players) {
      const session = this.roundPlayers.find((s) => s.id === p.id);
      if (!session) continue;
      this.setChips(session, p.stack);
      this.recordRound(session, staked(p), paidOut(p));
    }
    this.phase = 'result';
    this.turnDeadline = null;
    this.nextRoundAt = this.now() + BLACKJACK_TIMING.showResultMs;
    this.publish();
  }

  /** How many of the opening cards are out, whether the hole card's flipped, and the dealer's cards shown. */
  private reveal(now: number): { dealt: number; flipped: boolean; dealerCards: number } {
    const players = this.state?.players.length ?? 0;
    const total = (players + 1) * 2;
    const start = this.dealtAt - total * BLACKJACK_TIMING.dealMs;
    const dealt = Math.max(
      1,
      Math.min(total, Math.floor((now - start) / BLACKJACK_TIMING.dealMs) + 1),
    );
    if (this.settled) return { dealt: total, flipped: true, dealerCards: Infinity };
    const flipped = this.flipAt !== null && now >= this.flipAt;
    const dealerCards = flipped
      ? 2 + Math.floor((now - this.flipAt!) / BLACKJACK_TIMING.drawMs)
      : 2;
    return { dealt, flipped, dealerCards };
  }

  private revealKey(now: number): string {
    const r = this.reveal(now);
    // Includes the moment the deal ends: that's when the first player may act.
    const ready = now >= this.dealtAt;
    return `${r.dealt}|${ready}|${r.flipped}|${Math.min(r.dealerCards, this.state?.dealer.length ?? 0)}`;
  }

  private afterChange(): void {
    let state = this.state!;
    // Players who left turn insurance down, and their hands are stood, automatically.
    for (const id of state.insurance?.pending ?? [])
      if (this.left.has(id)) state = blackjack.applyBlackjackAction(state, id, 'noInsurance');
    for (
      let legal = blackjack.getBlackjackActions(state);
      legal && this.left.has(legal.playerId);
    ) {
      state = blackjack.applyBlackjackAction(state, legal.playerId, 'stand');
      legal = blackjack.getBlackjackActions(state);
    }
    this.state = state;

    if (state.isComplete) {
      // The players are done: the dealer plays out the hand, then it's settled.
      if (this.flipAt === null) {
        const now = this.now();
        this.flipAt = Math.max(now, this.dealtAt) + BLACKJACK_TIMING.flipMs;
        const draws = Math.max(0, state.dealer.length - 2);
        this.settleAt = this.flipAt + draws * BLACKJACK_TIMING.drawMs + BLACKJACK_TIMING.drawMs / 2;
        this.turnDeadline = null;
        // The stakes are on the felt; the winnings come when it's settled.
        for (const p of state.players) {
          const session = this.roundPlayers.find((x) => x.id === p.id);
          if (session) this.setChips(session, p.stack - paidOut(p));
        }
      }
    } else {
      // The engine tracks each player's stack (bets out); mirror it to their wallet.
      for (const p of state.players) {
        const session = this.roundPlayers.find((s) => s.id === p.id);
        if (session) this.setChips(session, p.stack);
      }
      this.turnDeadline = Math.max(this.now(), this.dealtAt) + BLACKJACK_TIMING.turnMs;
    }
    this.publish();
  }

  viewFor(viewerId: string): TableView {
    return { game: 'blackjack', state: this.view(viewerId) };
  }

  private view(viewerId: string): BlackjackView {
    const s = this.state;
    const now = this.now();
    const dealing = s !== null && !this.settled && now < this.dealtAt;
    const legal = s && !dealing ? blackjack.getBlackjackActions(s) : null;
    const r = this.reveal(now);
    this.shown = this.revealKey(now);
    const seatsRound = (s?.players.length ?? 0) + 1;
    // The opening deal goes round: player 1, 2, …, the dealer; then again.
    const out = (seat: number, card: number) => card >= 2 || card * seatsRound + seat < r.dealt;
    const hideHole = !r.flipped;
    const done = this.settled;
    return {
      phase: this.phase,
      seats: this.seats.map((x) => (x ? { id: x.id, name: x.name, chips: x.chips } : null)),
      limits: {
        min: this.layout.stakes.minBet,
        max: this.layout.stakes.maxBet,
      },
      bets: Object.fromEntries(this.bets),
      pairBets: Object.fromEntries(this.pairBets),
      threesBets: Object.fromEntries(this.threesBets),
      // Offered once the deal is out on the felt.
      insurance:
        s?.insurance && !dealing
          ? { pending: s.insurance.pending, cost: blackjack.insuranceOffer(s, viewerId) }
          : null,
      bettingEndsAt: this.bettingEndsAt,
      turnDeadline: this.turnDeadline,
      // The dealer's hole card stays hidden until the players are done.
      dealer: s
        ? s.dealer
            .slice(0, Math.min(r.dealerCards, s.dealer.length))
            .filter((_, i) => out(seatsRound - 1, i))
            .map((c, i) => (hideHole && i === 1 ? null : cardToString(c)))
        : [],
      dealerTotal:
        s && !hideHole
          ? blackjack.handTotal(s.dealer.slice(0, Math.min(r.dealerCards, s.dealer.length))).total
          : null,
      players: s
        ? s.players.map((p, seat) => ({
            id: p.id,
            hands: p.hands.map((h) => {
              // Split hands are past the deal: every card shows.
              const cards = p.hands.length > 1 ? h.cards : h.cards.filter((_, i) => out(seat, i));
              return {
                cards: cards.map(cardToString),
                total: blackjack.handTotal(cards).total,
                bet: h.bet,
                outcome: done ? h.outcome : null,
                payout: done ? h.payout : 0,
              };
            }),
            // The pair shows once both their cards are out; it's paid when the round settles.
            pairs: p.pairs && {
              bet: p.pairs.bet,
              result: out(seat, 1) ? p.pairs.result : null,
              payout: done ? p.pairs.payout : 0,
            },
            // 21+3 needs the dealer's up card too, which is out before their second card.
            threes: p.threes && {
              bet: p.threes.bet,
              result: out(seat, 1) ? p.threes.result : null,
              payout: done ? p.threes.payout : 0,
            },
            insurance: p.insurance && {
              bet: p.insurance.bet,
              payout: done ? p.insurance.payout : 0,
            },
          }))
        : [],
      turn: legal ? { playerId: legal.playerId, hand: legal.handIndex } : null,
      legal: legal && legal.playerId === viewerId ? legal : null,
      fairness: {
        commitment: this.fair?.commitment ?? null,
        seed: done ? (this.fair?.seed ?? null) : null,
      },
    };
  }
}
