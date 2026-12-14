import {
  WHEEL_SPIN_MS,
  createRng,
  wheel,
  type TableAction,
  type TableView,
  type WheelView,
} from '@chip-chums/shared';
import type { Session } from '../session';
import { Table, illegal, newFairSeed, type FairSeed, type TableError } from './table';

/**
 * A prize wheel: one player at a time pays to spin it. As with the slots, the
 * commitment for the NEXT spin is always on show, so the player can check
 * afterwards that the slice wasn't picked after they'd paid.
 */
export class WheelTable extends Table {
  private fair: FairSeed = newFairSeed();
  private lastSpinAt = -Infinity;
  private lastResult: (wheel.WheelResult & { seed: string; commitment: string }) | null = null;

  protected override onSeatsChanged(): void {
    this.publish();
  }

  handleAction(session: Session, action: TableAction['action']): TableError | null {
    if (action.type !== 'spin') return illegal('Unknown wheel action');
    const { bet } = action;
    const { minBet, maxBet } = this.layout.stakes;
    if (bet < minBet || bet > maxBet) return illegal(`Spins here are ${minBet} to ${maxBet} chips`);
    if (bet > session.chips)
      return { code: 'insufficient_chips', message: 'You don’t have enough chips' };
    const now = this.now();
    // Everyone watching sees the whole spin: no new one till it's stopped.
    if (now - this.lastSpinAt < WHEEL_SPIN_MS) return illegal('The wheel is still turning');

    const result = wheel.playWheel(bet, createRng(this.fair.seed));
    this.lastResult = { ...result, ...this.fair };
    this.lastSpinAt = now;
    this.fair = newFairSeed();
    this.setChips(session, session.chips - bet + result.payout);
    this.recordRound(session, bet, result.payout);
    this.publish();
    return null;
  }

  update(_now: number): void {}

  viewFor(_viewerId: string): TableView {
    return { game: 'wheel', state: this.view() };
  }

  private view(): WheelView {
    return {
      occupant: this.seated[0] ? { id: this.seated[0].id, name: this.seated[0].name } : null,
      limits: { min: this.layout.stakes.minBet, max: this.layout.stakes.maxBet },
      lastResult: this.lastResult,
      fairness: { nextCommitment: this.fair.commitment },
    };
  }
}
