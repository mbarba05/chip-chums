import type { PlayerAccount } from '../accounts/account';
import { horses, type HorsesView, type TableAction, type TableView } from '@chip-chums/shared';
import type { Session } from '../session';
import { Table, illegal, newFairSeed, type FairSeed, type TableError } from './table';

/** At most this many bets a player can have on one race. */
export const MAX_HORSE_BETS = 6;

interface Race {
  race: number;
  field: horses.Runner[];
  fair: FairSeed;
  bets: Map<string, { session: Session; bets: horses.HorseBet[] }>;
  run: horses.RaceRun | null;
  returned: Record<string, number> | null;
}

/**
 * The race book at Chip Downs. Races run on the clock (see horses.raceAt)
 * whether or not anyone bets. Each race's seed is committed before betting
 * opens, revealed as the gates open, and decides the finishing order. Chips
 * are taken when a bet is placed and paid when the last horse is home, even
 * if the player has walked away.
 */
export class HorsesTable extends Table {
  private current: Race = this.open(horses.raceAt(this.now()).race);
  private winners: HorsesView['winners'] = [];

  protected override onSeatsChanged(): void {
    this.publish();
  }

  private open(race: number): Race {
    return {
      race,
      field: horses.fieldFor(race),
      fair: newFairSeed(),
      bets: new Map(),
      run: null,
      returned: null,
    };
  }

  private phase(now = this.now()): HorsesView['phase'] {
    const { race, elapsed } = horses.raceAt(now);
    if (race !== this.current.race) return 'betting';
    if (elapsed < horses.BETTING_MS) return 'betting';
    return elapsed < horses.BETTING_MS + horses.RACE_OVER_MS ? 'running' : 'result';
  }

  /** Bets on a race that hasn't been paid yet. */
  override inPlay(account: PlayerAccount): number {
    if (this.current.returned) return 0;
    for (const { session, bets } of this.current.bets.values())
      if (session.account === account) return bets.reduce((sum, b) => sum + b.amount, 0);
    return 0;
  }

  handleAction(session: Session, action: TableAction['action']): TableError | null {
    if (action.type !== 'bet' || !('runner' in action)) return illegal('Unknown race book action');
    this.update(this.now());
    if (this.phase() !== 'betting')
      return illegal('They’re off: bets are closed till the next race');
    const { minBet, maxBet } = this.layout.stakes;
    if (action.amount < minBet || action.amount > maxBet)
      return illegal(`Bets here are ${minBet} to ${maxBet} chips`);
    if (action.amount > session.chips)
      return { code: 'insufficient_chips', message: 'You don’t have enough chips' };
    const mine = this.current.bets.get(session.id) ?? { session, bets: [] };
    if (mine.bets.length >= MAX_HORSE_BETS)
      return illegal(`At most ${MAX_HORSE_BETS} bets on one race`);
    this.setChips(session, session.chips - action.amount);
    mine.bets.push({ runner: action.runner, amount: action.amount });
    this.current.bets.set(session.id, mine);
    this.publish();
    return null;
  }

  update(now: number): void {
    const { race, elapsed } = horses.raceAt(now);
    const r = this.current;
    const gatesOpen = race > r.race || elapsed >= horses.BETTING_MS;
    const over = race > r.race || elapsed >= horses.BETTING_MS + horses.RACE_OVER_MS;
    if (gatesOpen && !r.run) {
      r.run = horses.runRace(r.fair.seed, r.field);
      this.publish();
    }
    if (over && !r.returned) this.settle();
    if (race > r.race) {
      this.current = this.open(race);
      this.publish();
    }
  }

  /** Pay the winners, once every horse is home. */
  private settle(): void {
    const r = this.current;
    const run = r.run!;
    r.returned = {};
    for (const [id, { session, bets }] of r.bets) {
      const won = bets.reduce((sum, b) => sum + horses.settle(b, r.field, run), 0);
      r.returned[id] = won;
      if (won > 0) this.setChips(session, session.chips + won);
      this.recordRound(
        session,
        bets.reduce((sum, b) => sum + b.amount, 0),
        won,
      );
    }
    const winner = r.field[run.order[0]!]!;
    this.winners = [{ race: r.race, name: winner.name, pays: winner.pays }, ...this.winners].slice(
      0,
      5,
    );
    this.publish();
  }

  viewFor(_viewerId: string): TableView {
    return { game: 'horses', state: this.view() };
  }

  private view(): HorsesView {
    const r = this.current;
    return {
      race: r.race,
      phase: this.phase(),
      field: r.field,
      seats: this.seats.map((x) => (x ? { id: x.id, name: x.name, chips: x.chips } : null)),
      limits: { min: this.layout.stakes.minBet, max: this.layout.stakes.maxBet },
      bets: Object.fromEntries([...r.bets].map(([id, { bets }]) => [id, bets])),
      run: r.run ? { ...r.run, ...r.fair } : null,
      returned: r.returned,
      winners: this.winners,
      fairness: { commitment: r.fair.commitment },
    };
  }
}
