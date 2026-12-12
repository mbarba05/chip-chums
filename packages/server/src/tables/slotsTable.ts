import {
  createRng,
  slots,
  type TableAction,
  type SlotsView,
  type TableView,
} from '@chip-chums/shared';
import type { Session } from '../session';
import { Table, illegal, newFairSeed, type FairSeed, type TableError } from './table';

export const SLOTS_COOLDOWN_MS = 1200;

/**
 * A single-seat slot machine. The commitment for the NEXT spin is always on
 * display, so a player can verify after each spin that the result wasn't
 * picked after they pulled the lever.
 */
export class SlotsTable extends Table {
  private fair: FairSeed = newFairSeed();
  private lastSpinAt = -Infinity;
  private lastResult: (slots.SlotResult & { seed: string; commitment: string }) | null = null;

  protected override onSeatsChanged(): void {
    this.publish();
  }

  handleAction(session: Session, action: TableAction['action']): TableError | null {
    if (action.type !== 'spin') return illegal('Unknown slots action');
    const { bet } = action;
    const { minBet, maxBet } = this.layout.stakes;
    if (bet < minBet || bet > maxBet) {
      return illegal(`Bets on this machine are ${minBet} to ${maxBet} chips`);
    }
    if (bet > session.chips)
      return { code: 'insufficient_chips', message: 'You don’t have enough chips' };
    const now = this.now();
    if (now - this.lastSpinAt < SLOTS_COOLDOWN_MS) return illegal('The reels are still spinning');

    const result = slots.playSlots(bet, createRng(this.fair.seed));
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
    return { game: 'slots', state: this.view() };
  }

  private view(): SlotsView {
    return {
      occupant: this.seated[0] ? { id: this.seated[0].id, name: this.seated[0].name } : null,
      limits: { min: this.layout.stakes.minBet, max: this.layout.stakes.maxBet },
      lastResult: this.lastResult,
      fairness: { nextCommitment: this.fair.commitment },
    };
  }
}
