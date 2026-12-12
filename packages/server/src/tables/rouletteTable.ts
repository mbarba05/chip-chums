import type { PlayerAccount } from '../accounts/account';
import {
  createRng,
  roulette,
  type TableAction,
  type RouletteView,
  type TableView,
} from '@chip-chums/shared';
import type { Session } from '../session';
import { Table, illegal, newFairSeed, type FairSeed, type TableError } from './table';

export const ROULETTE_TIMING = {
  /** The wheel spins this long after the first bet of a round. */
  bettingMs: 15_000,
  showResultMs: 6000,
  maxBetsPerPlayer: 20,
};

interface SpinResult {
  number: number;
  color: roulette.PocketColor;
  /** Chips returned per player. */
  returned: Record<string, number>;
  seed: string;
  commitment: string;
}

/**
 * Shared roulette wheel. The commitment for the next spin is published while
 * bets are open; chips are taken when a bet is placed and winnings are paid
 * when the ball lands (even if the player has walked away).
 */
export class RouletteTable extends Table {
  private phase: 'betting' | 'result' = 'betting';
  private bets = new Map<string, { session: Session; bets: roulette.RouletteBet[] }>();
  private spinAt: number | null = null;
  private nextRoundAt: number | null = null;
  private fair: FairSeed = newFairSeed();
  private lastResult: SpinResult | null = null;

  protected override onSeatsChanged(): void {
    this.publish();
  }

  /** Bets placed but not yet spun. */
  override inPlay(account: PlayerAccount): number {
    if (this.phase !== 'betting') return 0;
    for (const { session, bets } of this.bets.values()) {
      if (session.account === account) return bets.reduce((sum, b) => sum + b.amount, 0);
    }
    return 0;
  }

  handleAction(session: Session, action: TableAction['action']): TableError | null {
    if (action.type !== 'bets') return illegal('Unknown roulette action');
    if (this.phase !== 'betting') return illegal('No more bets: the ball is rolling');
    const existing = this.bets.get(session.id)?.bets ?? [];
    if (existing.length + action.bets.length > ROULETTE_TIMING.maxBetsPerPlayer) {
      return illegal(`At most ${ROULETTE_TIMING.maxBetsPerPlayer} bets per spin`);
    }
    try {
      action.bets.forEach((b) => roulette.validateBet(b as roulette.RouletteBet));
    } catch (error) {
      return illegal((error as Error).message);
    }
    const { minBet, maxBet } = this.layout.stakes;
    if (action.bets.some((b) => b.amount < minBet || b.amount > maxBet)) {
      return illegal(`Each bet at this table must be ${minBet} to ${maxBet} chips`);
    }
    const total = action.bets.reduce((sum, b) => sum + b.amount, 0);
    if (total > session.chips)
      return { code: 'insufficient_chips', message: 'You don’t have enough chips' };

    this.setChips(session, session.chips - total);
    this.bets.set(session.id, {
      session,
      bets: [...existing, ...(action.bets as roulette.RouletteBet[])],
    });
    this.spinAt ??= this.now() + ROULETTE_TIMING.bettingMs;
    this.publish();
    return null;
  }

  update(now: number): void {
    if (this.phase === 'betting' && this.spinAt !== null && now >= this.spinAt) this.spin();
    else if (this.phase === 'result' && this.nextRoundAt !== null && now >= this.nextRoundAt) {
      this.phase = 'betting';
      this.bets = new Map();
      this.spinAt = null;
      this.nextRoundAt = null;
      this.fair = newFairSeed();
      this.publish();
    }
  }

  private spin(): void {
    const number = roulette.spinWheel(createRng(this.fair.seed));
    const returned: Record<string, number> = {};
    for (const [id, { session, bets }] of this.bets) {
      const won = roulette.settleBets(bets, number).reduce((sum, o) => sum + o.returned, 0);
      returned[id] = won;
      if (won > 0) this.setChips(session, session.chips + won);
      this.recordRound(
        session,
        bets.reduce((sum, b) => sum + b.amount, 0),
        won,
      );
    }
    this.lastResult = { number, color: roulette.pocketColor(number), returned, ...this.fair };
    this.phase = 'result';
    this.spinAt = null;
    this.nextRoundAt = this.now() + ROULETTE_TIMING.showResultMs;
    this.publish();
  }

  viewFor(_viewerId: string): TableView {
    return { game: 'roulette', state: this.view() };
  }

  private view(): RouletteView {
    return {
      phase: this.phase,
      seats: this.seats.map((x) => (x ? { id: x.id, name: x.name, chips: x.chips } : null)),
      limits: { min: this.layout.stakes.minBet, max: this.layout.stakes.maxBet },
      spinAt: this.spinAt,
      bets: Object.fromEntries([...this.bets].map(([id, { bets }]) => [id, bets])),
      lastResult: this.lastResult,
      fairness: { commitment: this.fair.commitment },
    };
  }
}
