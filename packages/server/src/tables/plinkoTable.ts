import {
  createRng,
  plinko,
  type PlinkoDrop,
  type PlinkoView,
  type TableAction,
  type TableView,
} from '@chip-chums/shared';
import type { Session } from '../session';
import { Table, illegal, newFairSeed, type FairSeed, type TableError } from './table';

/**
 * A plinko board: one player at a time drops chips down it, a few a second
 * if they like (several can be falling at once). Each drop has its own seed,
 * and as with the slots the commitment for the NEXT drop is always on show,
 * so the player can check afterwards that the bounces weren't picked after
 * they'd paid. The chips are paid as the drop is made; the board and the
 * screen show it falling into its pocket.
 */
export class PlinkoTable extends Table {
  private fair: FairSeed = newFairSeed();
  private lastDropAt = -Infinity;
  private readonly drops: PlinkoDrop[] = [];

  protected override onSeatsChanged(): void {
    this.publish();
  }

  handleAction(session: Session, action: TableAction['action']): TableError | null {
    if (action.type !== 'drop') return illegal('Unknown plinko action');
    const { bet } = action;
    const { minBet, maxBet } = this.layout.stakes;
    if (bet < minBet || bet > maxBet) return illegal(`Drops here are ${minBet} to ${maxBet} chips`);
    if (bet > session.chips)
      return { code: 'insufficient_chips', message: 'You don’t have enough chips' };
    const now = this.now();
    if (now - this.lastDropAt < plinko.PLINKO_GAP_MS) return illegal('One chip at a time!');

    const result = plinko.playPlinko(bet, createRng(this.fair.seed));
    this.drops.push({ ...result, ...this.fair });
    if (this.drops.length > plinko.PLINKO_RECENT) this.drops.shift();
    this.lastDropAt = now;
    this.fair = newFairSeed();
    this.setChips(session, session.chips - bet + result.payout);
    this.recordRound(session, bet, result.payout);
    this.publish();
    return null;
  }

  update(_now: number): void {}

  viewFor(_viewerId: string): TableView {
    return { game: 'plinko', state: this.view() };
  }

  private view(): PlinkoView {
    return {
      occupant: this.seated[0] ? { id: this.seated[0].id, name: this.seated[0].name } : null,
      limits: { min: this.layout.stakes.minBet, max: this.layout.stakes.maxBet },
      drops: [...this.drops],
      fairness: { nextCommitment: this.fair.commitment },
    };
  }
}
