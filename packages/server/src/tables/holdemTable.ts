import type { PlayerAccount } from '../accounts/account';
import {
  cardToString,
  holdem,
  type TableAction,
  type HoldemView,
  type TableView,
} from '@chip-chums/shared';
import type { Session } from '../session';
import { Table, illegal, newFairSeed, type FairSeed, type TableError } from './table';

export const HOLDEM_TIMING = {
  /** Pause before a new hand starts. */
  startDelayMs: 3000,
  /** Time a player has to act before auto check/fold. */
  turnMs: 30_000,
  /** How long the showdown stays on screen. */
  showResultMs: 5000,
};

/**
 * Runs back-to-back Hold'em hands for whoever is seated.
 *
 * Chip safety: when a hand starts, each player's stack (their wallet, capped
 * at the table's max buy-in) moves onto the table and the final stack is paid
 * back when the hand ends. A player who stands up mid-hand can't spend chips
 * that are still in play, and they're auto-folded when their turn comes.
 */
export class HoldemTable extends Table {
  private state: holdem.HoldemState | null = null;
  private handPlayers: Session[] = [];
  private fair: FairSeed | null = null;
  private revealSeed = false;
  private dealerSeat = -1;
  private nextHandAt: number | null = null;
  private turnDeadline: number | null = null;
  private readonly left = new Set<string>();
  private handNumber = 0;

  /** Blinds come from the table's stakes: minBet is the big blind. */
  private get blinds(): holdem.HoldemConfig {
    const big = this.layout.stakes.minBet;
    return { smallBlind: Math.max(1, Math.floor(big / 2)), bigBlind: big };
  }

  /** The most chips a player can bring into a hand at this table. */
  private get maxBuyIn(): number {
    return this.layout.stakes.maxBet;
  }

  protected override onSeatsChanged(): void {
    const handRunning = this.state !== null && !this.state.isComplete;
    if (!handRunning && this.nextHandAt === null && this.eligible().length >= 2) {
      this.nextHandAt = this.now() + HOLDEM_TIMING.startDelayMs;
    }
    this.publish();
  }

  override inPlay(account: PlayerAccount): number {
    if (!this.state || this.state.isComplete) return 0;
    const session = this.handPlayers.find((s) => s.account === account);
    const p = session && this.state.players.find((x) => x.id === session.id);
    return p ? p.stack + p.committed : 0;
  }

  protected override onStand(session: Session): void {
    if (!this.state || this.state.isComplete) return;
    if (!this.handPlayers.includes(session)) return;
    this.left.add(session.id);
    this.afterChange();
  }

  handleAction(session: Session, action: TableAction['action']): TableError | null {
    if (!this.state || this.state.isComplete) return illegal('No hand in progress');
    try {
      this.state = holdem.applyAction(this.state, session.id, action as holdem.HoldemAction);
    } catch (error) {
      if (error instanceof holdem.IllegalActionError) return illegal(error.message);
      throw error;
    }
    this.afterChange();
    return null;
  }

  update(now: number): void {
    if (this.nextHandAt !== null && now >= this.nextHandAt) {
      this.nextHandAt = null;
      this.startNextHand();
    } else if (this.turnDeadline !== null && now >= this.turnDeadline && this.state) {
      const legal = holdem.getLegalActions(this.state);
      if (legal) {
        this.state = holdem.applyAction(this.state, legal.playerId, {
          type: legal.canCheck ? 'check' : 'fold',
        });
        this.afterChange();
      }
    }
  }

  private eligible(): Session[] {
    return this.seated.filter((s) => s.chips >= this.blinds.bigBlind);
  }

  private startNextHand(): void {
    const players = this.eligible();
    if (players.length < 2) {
      this.state = null;
      this.publish();
      return;
    }
    // Move the dealer button to the next eligible seat.
    const seatOf = (s: Session) => this.seats.indexOf(s);
    const after = players.find((s) => seatOf(s) > this.dealerSeat) ?? players[0]!;
    this.dealerSeat = seatOf(after);

    this.fair = newFairSeed();
    this.revealSeed = false;
    this.left.clear();
    this.handPlayers = players;
    this.handNumber++;
    this.state = holdem.startHand({
      players: players.map((s) => ({ id: s.id, stack: Math.min(s.chips, this.maxBuyIn) })),
      dealerIndex: players.indexOf(after),
      config: this.blinds,
      seed: this.fair.seed,
    });
    // Move each player's stack (up to the max buy-in) from their wallet onto the table.
    for (const p of this.state.players) {
      const session = players.find((s) => s.id === p.id)!;
      this.setChips(session, session.chips - p.stack - p.committed);
    }
    this.afterChange();
  }

  private afterChange(): void {
    let state = this.state!;
    // Players who walked away are folded as soon as it's their turn.
    while (
      !state.isComplete &&
      state.toAct !== null &&
      this.left.has(state.players[state.toAct]!.id)
    ) {
      state = holdem.applyAction(state, state.players[state.toAct]!.id, { type: 'fold' });
    }
    this.state = state;

    if (state.isComplete) {
      for (const p of state.players) {
        const session = this.handPlayers.find((s) => s.id === p.id);
        if (!session) continue;
        this.setChips(session, session.chips + p.stack);
        this.recordRound(session, p.committed, state.result?.payouts[p.id] ?? 0);
      }
      this.revealSeed = true;
      this.turnDeadline = null;
      this.nextHandAt = this.now() + HOLDEM_TIMING.showResultMs;
    } else {
      this.turnDeadline = this.now() + HOLDEM_TIMING.turnMs;
    }
    this.publish();
  }

  viewFor(viewerId: string): TableView {
    return { game: 'holdem', state: this.view(viewerId) };
  }

  private view(viewerId: string): HoldemView {
    const s = this.state;
    const base = {
      seats: this.seats.map((x) => (x ? { id: x.id, name: x.name, chips: x.chips } : null)),
      blinds: this.blinds,
      maxBuyIn: this.maxBuyIn,
      nextHandAt: this.nextHandAt,
    };
    if (!s) return { ...base, phase: 'waiting' };

    const legal = holdem.getLegalActions(s);
    return {
      ...base,
      phase: s.isComplete ? 'result' : 'playing',
      handNumber: this.handNumber,
      street: s.street,
      board: s.board.map(cardToString),
      pot: s.players.reduce((sum, p) => sum + p.committed, 0),
      currentBet: s.currentBet,
      dealerId: s.players[s.dealerIndex]!.id,
      toAct: s.toAct === null ? null : s.players[s.toAct]!.id,
      turnDeadline: this.turnDeadline,
      players: s.players.map((p) => ({
        id: p.id,
        stack: p.stack,
        bet: p.bet,
        committed: p.committed,
        folded: p.folded,
        allIn: p.allIn,
        // Only you see your hole cards, until a showdown reveals the live hands.
        hole:
          p.id === viewerId || (s.street === 'showdown' && !p.folded)
            ? p.hole.map(cardToString)
            : p.hole.map(() => null),
      })),
      legal: legal && legal.playerId === viewerId ? legal : null,
      result: s.result && {
        payouts: s.result.payouts,
        wonWithoutShowdown: s.result.wonWithoutShowdown,
        hands: Object.fromEntries(
          Object.entries(s.result.hands).map(([id, h]) => [
            id,
            { name: h.name, cards: h.cards.map(cardToString) },
          ]),
        ),
      },
      fairness: {
        commitment: this.fair?.commitment ?? null,
        seed: this.revealSeed ? (this.fair?.seed ?? null) : null,
      },
    };
  }
}
