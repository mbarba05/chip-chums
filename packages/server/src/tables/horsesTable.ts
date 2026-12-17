import type { PlayerAccount } from '../accounts/account';
import { horses, type HorsesView, type TableAction, type TableView } from '@chip-chums/shared';
import type { Session } from '../session';
import { Table, illegal, newFairSeed, type FairSeed, type TableError } from './table';

/** At most this many bets a player can have on one race. */
export const MAX_HORSE_BETS = 6;

/** One race on the card: who's running, its committed seed, and (once the gates open) how it went. */
interface CardRace {
  race: number;
  field: horses.Runner[];
  fair: FairSeed;
  run: horses.RaceRun | null;
}

/**
 * The races at Chip Downs, shared by every betting window in a lobby (the race book
 * upstairs and the window at the track). They all take bets on the same race with the
 * same committed seed, so the race run on the track, the one on the screens and the one
 * each window pays out on are one race.
 */
export class RaceCard {
  private readonly races = new Map<number, CardRace>();
  /** The last few winners, newest first. */
  winners: HorsesView['winners'] = [];

  race(race: number): CardRace {
    let r = this.races.get(race);
    if (!r) {
      r = { race, field: horses.fieldFor(race), fair: newFairSeed(), run: null };
      this.races.set(race, r);
    }
    return r;
  }

  /** Run any race whose gates have opened; note the winner once every horse is home. */
  update(now: number): void {
    const { race, elapsed } = horses.raceAt(now);
    for (const r of this.races.values()) {
      const gatesOpen = r.race < race || elapsed >= horses.BETTING_MS;
      const over = r.race < race || elapsed >= horses.BETTING_MS + horses.RACE_OVER_MS;
      if (gatesOpen && !r.run) r.run = horses.runRace(r.fair.seed, r.field);
      if (over && r.run && !this.winners.some((w) => w.race === r.race)) {
        const winner = r.field[r.run.order[0]!]!;
        this.winners = [
          { race: r.race, name: winner.name, pays: winner.pays },
          ...this.winners,
        ].slice(0, 5);
      }
    }
    // Keep a few past races, for any window still paying one out.
    for (const old of this.races.keys()) if (old < race - 3) this.races.delete(old);
    this.race(race);
  }
}

/** Each lobby's race card. */
const cards = new WeakMap<object, RaceCard>();
export function raceCardFor(lobby: object): RaceCard {
  let card = cards.get(lobby);
  if (!card) cards.set(lobby, (card = new RaceCard()));
  return card;
}

/** A window's bets on one race, and what it paid. */
interface Race {
  race: number;
  bets: Map<string, { session: Session; bets: horses.HorseBet[] }>;
  /** Whether this window has shown the race's run yet. */
  shownRun: boolean;
  returned: Record<string, number> | null;
}

/**
 * A betting window on Chip Downs (the race book upstairs, or the window at the
 * track). Races run on the clock (see horses.raceAt) whether or not anyone bets,
 * from the lobby's race card (shared by every window). Each race's seed is
 * committed before betting opens, revealed as the gates open, and decides the
 * finishing order. Chips are taken when a bet is placed and paid when the last
 * horse is home, even if the player has walked away.
 */
export class HorsesTable extends Table {
  private readonly card = raceCardFor(this.lobby);
  private current: Race = this.open(horses.raceAt(this.now()).race);

  protected override onSeatsChanged(): void {
    this.publish();
  }

  private open(race: number): Race {
    this.card.race(race);
    return { race, bets: new Map(), shownRun: false, returned: null };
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
    this.card.update(now);
    const { race, elapsed } = horses.raceAt(now);
    const r = this.current;
    const over = race > r.race || elapsed >= horses.BETTING_MS + horses.RACE_OVER_MS;
    if (this.card.race(r.race).run && !r.shownRun) {
      r.shownRun = true;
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
    const { run, field } = this.card.race(r.race);
    r.returned = {};
    for (const [id, { session, bets }] of r.bets) {
      const won = bets.reduce((sum, b) => sum + horses.settle(b, field, run!), 0);
      r.returned[id] = won;
      if (won > 0) this.setChips(session, session.chips + won);
      this.recordRound(
        session,
        bets.reduce((sum, b) => sum + b.amount, 0),
        won,
      );
    }
    this.publish();
  }

  viewFor(_viewerId: string): TableView {
    return { game: 'horses', state: this.view() };
  }

  private view(): HorsesView {
    const r = this.current;
    const card = this.card.race(r.race);
    return {
      race: r.race,
      phase: this.phase(),
      field: card.field,
      seats: this.seats.map((x) => (x ? { id: x.id, name: x.name, chips: x.chips } : null)),
      limits: { min: this.layout.stakes.minBet, max: this.layout.stakes.maxBet },
      bets: Object.fromEntries([...r.bets].map(([id, { bets }]) => [id, bets])),
      run: card.run && r.shownRun ? { ...card.run, ...card.fair } : null,
      returned: r.returned,
      winners: this.card.winners,
      fairness: { commitment: card.fair.commitment },
    };
  }
}
