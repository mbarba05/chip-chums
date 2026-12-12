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
};

/**
 * Rounds cycle betting → playing → result. Bets are only taken from chips
 * when the round starts; standing up before then cancels your bet.
 */
export class BlackjackTable extends Table {
  private phase: 'betting' | 'playing' | 'result' = 'betting';
  private readonly bets = new Map<string, number>();
  private bettingEndsAt: number | null = null;
  private state: blackjack.BlackjackState | null = null;
  private roundPlayers: Session[] = [];
  private readonly left = new Set<string>();
  private fair: FairSeed | null = null;
  private turnDeadline: number | null = null;
  private nextRoundAt: number | null = null;

  protected override onSeatsChanged(): void {
    this.publish();
  }

  protected override onStand(session: Session): void {
    this.bets.delete(session.id);
    if (this.phase === 'playing' && this.roundPlayers.includes(session)) {
      this.left.add(session.id);
      this.afterChange();
    }
  }

  /** Bets on the felt during a round (the engine has already taken them from the stack). */
  override inPlay(account: PlayerAccount): number {
    if (this.phase !== 'playing' || !this.state || this.state.isComplete) return 0;
    const session = this.roundPlayers.find((s) => s.account === account);
    const p = session && this.state.players.find((x) => x.id === session.id);
    return p ? p.hands.reduce((sum, h) => sum + h.bet, 0) : 0;
  }

  handleAction(session: Session, action: TableAction['action']): TableError | null {
    if (action.type === 'bet') return this.placeBet(session, action.amount);
    if (this.phase !== 'playing' || !this.state) return illegal('Wait for the next round');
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

  private placeBet(session: Session, amount: number): TableError | null {
    const { minBet, maxBet } = this.layout.stakes;
    if (this.phase !== 'betting') return illegal('Betting is closed for this round');
    if (amount < minBet || amount > maxBet) return illegal(`Bets are ${minBet} to ${maxBet} chips`);
    if (amount > session.chips)
      return { code: 'insufficient_chips', message: 'You don’t have enough chips' };
    this.bets.set(session.id, amount);
    this.bettingEndsAt ??= this.now() + BLACKJACK_TIMING.bettingMs;
    if (this.seated.every((s) => this.bets.has(s.id))) this.startRound();
    else this.publish();
    return null;
  }

  update(now: number): void {
    if (this.phase === 'betting' && this.bettingEndsAt !== null && now >= this.bettingEndsAt) {
      this.startRound();
    } else if (
      this.phase === 'playing' &&
      this.turnDeadline !== null &&
      now >= this.turnDeadline &&
      this.state
    ) {
      const legal = blackjack.getBlackjackActions(this.state);
      if (legal) {
        this.state = blackjack.applyBlackjackAction(this.state, legal.playerId, 'stand');
        this.afterChange();
      }
    } else if (this.phase === 'result' && this.nextRoundAt !== null && now >= this.nextRoundAt) {
      this.phase = 'betting';
      this.state = null;
      this.bets.clear();
      this.bettingEndsAt = null;
      this.nextRoundAt = null;
      this.publish();
    }
  }

  private startRound(): void {
    this.bettingEndsAt = null;
    const players = this.seated.filter((s) => {
      const bet = this.bets.get(s.id);
      return bet !== undefined && bet <= s.chips;
    });
    if (players.length === 0) {
      this.bets.clear();
      this.publish();
      return;
    }
    this.fair = newFairSeed();
    this.left.clear();
    this.roundPlayers = players;
    this.state = blackjack.startRound({
      players: players.map((s) => ({ id: s.id, stack: s.chips, bet: this.bets.get(s.id)! })),
      seed: this.fair.seed,
      config: { ...blackjack.DEFAULT_BLACKJACK_CONFIG, ...this.layout.stakes },
    });
    this.phase = 'playing';
    this.afterChange();
  }

  private afterChange(): void {
    let state = this.state!;
    // Hands of players who left are stood automatically.
    for (
      let legal = blackjack.getBlackjackActions(state);
      legal && this.left.has(legal.playerId);
    ) {
      state = blackjack.applyBlackjackAction(state, legal.playerId, 'stand');
      legal = blackjack.getBlackjackActions(state);
    }
    this.state = state;

    // The engine tracks each player's stack (bets out, winnings in); mirror it to their wallet.
    for (const p of state.players) {
      const session = this.roundPlayers.find((s) => s.id === p.id);
      if (session) this.setChips(session, p.stack);
    }

    if (state.isComplete) {
      for (const p of state.players) {
        const session = this.roundPlayers.find((s) => s.id === p.id);
        const staked = p.hands.reduce((sum, h) => sum + h.bet, 0);
        const returned = p.hands.reduce((sum, h) => sum + h.payout, 0);
        if (session) this.recordRound(session, staked, returned);
      }
      this.phase = 'result';
      this.turnDeadline = null;
      this.nextRoundAt = this.now() + BLACKJACK_TIMING.showResultMs;
    } else {
      this.turnDeadline = this.now() + BLACKJACK_TIMING.turnMs;
    }
    this.publish();
  }

  viewFor(viewerId: string): TableView {
    return { game: 'blackjack', state: this.view(viewerId) };
  }

  private view(viewerId: string): BlackjackView {
    const s = this.state;
    const legal = s ? blackjack.getBlackjackActions(s) : null;
    const hideHole = s !== null && !s.isComplete;
    return {
      phase: this.phase,
      seats: this.seats.map((x) => (x ? { id: x.id, name: x.name, chips: x.chips } : null)),
      limits: {
        min: this.layout.stakes.minBet,
        max: this.layout.stakes.maxBet,
      },
      bets: Object.fromEntries(this.bets),
      bettingEndsAt: this.bettingEndsAt,
      turnDeadline: this.turnDeadline,
      // The dealer's hole card stays hidden until the players are done.
      dealer: s ? s.dealer.map((c, i) => (hideHole && i === 1 ? null : cardToString(c))) : [],
      dealerTotal: s && !hideHole ? blackjack.handTotal(s.dealer).total : null,
      players: s
        ? s.players.map((p) => ({
            id: p.id,
            hands: p.hands.map((h) => ({
              cards: h.cards.map(cardToString),
              total: blackjack.handTotal(h.cards).total,
              bet: h.bet,
              outcome: h.outcome,
              payout: h.payout,
            })),
          }))
        : [],
      turn: legal ? { playerId: legal.playerId, hand: legal.handIndex } : null,
      legal: legal && legal.playerId === viewerId ? legal : null,
      fairness: {
        commitment: this.fair?.commitment ?? null,
        seed: s?.isComplete ? (this.fair?.seed ?? null) : null,
      },
    };
  }
}
