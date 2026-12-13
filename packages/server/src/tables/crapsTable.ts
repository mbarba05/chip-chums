import type { PlayerAccount } from '../accounts/account';
import {
  craps,
  createRng,
  type CrapsView,
  type TableAction,
  type TableView,
} from '@chip-chums/shared';
import type { Session } from '../session';
import { Table, illegal, newFairSeed, type FairSeed, type TableError } from './table';

export const CRAPS_TIMING = {
  /** The dice are thrown this long after betting opens (the shooter can throw sooner). */
  bettingMs: 20_000,
  /** The shooter may throw once betting has been open this long. */
  minBettingMs: 5000,
  /** How long a roll's result shows before the next round of betting. */
  showResultMs: 3500,
  /** Most bets one player can have on the table at once. */
  maxBetsPerPlayer: 24,
};

interface Stake {
  session: Session;
  bets: craps.TableBet[];
}

/**
 * The craps table: one shooter rolls for everyone.
 *
 * Bets stay on the table from roll to roll until they're decided (a pass
 * line bet can ride through many rolls). Chips are taken when a bet is placed
 * and paid when it wins, even if the player has walked away: their bets keep
 * playing, and the dice keep rolling while any bets are down. Each roll has
 * its own committed seed, published while bets are open.
 *
 * The shooter is a seated player; the dice move to the next seat when they
 * seven out (or stand up).
 */
export class CrapsTable extends Table {
  private phase: 'betting' | 'rolling' = 'betting';
  private point: craps.Point | null = null;
  private bets = new Map<string, Stake>();
  /** Players who keep their place, buy and hardway bets working on come-out rolls. */
  private working = new Map<string, boolean>();
  private shooter: Session | null = null;
  private openedAt = 0;
  private rollAt: number | null = null;
  private nextRoundAt: number | null = null;
  private fair: FairSeed = newFairSeed();
  private lastRoll: CrapsView['lastRoll'] = null;

  protected override onSeatsChanged(): void {
    if (!this.shooter || !this.seats.includes(this.shooter)) this.passDice();
    this.publish();
  }

  /** Bets on the table aren't in the wallet; they're saved with it. */
  override inPlay(account: PlayerAccount): number {
    let total = 0;
    for (const { session, bets } of this.bets.values())
      if (session.account === account) total += bets.reduce((s, b) => s + b.amount, 0);
    return total;
  }

  handleAction(session: Session, action: TableAction['action']): TableError | null {
    if (action.type === 'roll') {
      if (session !== this.shooter) return illegal('Only the shooter throws the dice');
      if (this.phase !== 'betting' || this.rollAt === null)
        return illegal('Wait for bets before throwing');
      if (this.now() < this.openedAt + CRAPS_TIMING.minBettingMs)
        return illegal('Give everyone a moment to bet');
      this.roll();
      return null;
    }
    if (action.type === 'working') {
      this.working.set(session.id, action.working);
      this.publish();
      return null;
    }
    if (this.phase !== 'betting') return illegal('Wait for the dice to settle');
    if (action.type === 'remove') return this.takeDown(session, action.spot);
    if (action.type !== 'bets') return illegal('Unknown craps action');
    const mine = this.bets.get(session.id)?.bets ?? [];
    // Hop dice in one order, so 5-2 and 2-5 are the same spot.
    const placing = (action.bets as craps.CrapsBet[]).map((b) =>
      b.type === 'hop' ? { ...b, dice: craps.hopDice(b.dice) } : b,
    );
    if (mine.length + placing.length > CRAPS_TIMING.maxBetsPerPlayer)
      return illegal(`At most ${CRAPS_TIMING.maxBetsPerPlayer} bets on the table`);
    const { minBet, maxBet } = this.layout.stakes;
    const all = [...mine];
    for (const bet of placing) {
      const error = craps.placementError(bet, this.point, all);
      if (error) return illegal(error);
      // Odds are limited by the bet they back instead. Hardways and one-roll bets have
      // no minimum (like the $1 props at a real table), so a horn can go down in 4s.
      const small = bet.type === 'hard' || bet.type === 'prop' || bet.type === 'hop';
      if (bet.type !== 'odds' && bet.amount > maxBet)
        return illegal(`Each bet at this table can be at most ${maxBet} chips`);
      if (bet.type !== 'odds' && !small && bet.amount < minBet)
        return illegal(`Line, field and number bets at this table start at ${minBet} chips`);
      all.push(bet);
    }
    const total = placing.reduce((s, b) => s + b.amount, 0);
    if (total > session.chips)
      return { code: 'insufficient_chips', message: 'You don’t have enough chips' };

    this.setChips(session, session.chips - total);
    this.bets.set(session.id, { session, bets: mergeBets(all) });
    if (this.rollAt === null) {
      // The first bet of a round starts the clock.
      this.openedAt = this.now();
      this.rollAt = this.openedAt + CRAPS_TIMING.bettingMs;
    }
    this.publish();
    return null;
  }

  /** Take a bet down and hand the chips back (with any odds riding on it). */
  private takeDown(session: Session, spot: string): TableError | null {
    const stake = this.bets.get(session.id);
    const bet = stake?.bets.find((b) => craps.spotOf(b) === spot);
    if (!stake || !bet) return illegal('You have no bet there');
    const error = craps.removalError(bet, this.point);
    if (error) return illegal(error);
    const going = [bet, ...craps.oddsBehind(bet, stake.bets)];
    stake.bets = stake.bets.filter((b) => !going.includes(b));
    if (!stake.bets.length) this.bets.delete(session.id);
    this.setChips(session, session.chips + going.reduce((s, b) => s + b.amount, 0));
    this.publish();
    return null;
  }

  update(now: number): void {
    if (this.phase === 'betting' && this.rollAt !== null && now >= this.rollAt) this.roll();
    else if (this.phase === 'rolling' && this.nextRoundAt !== null && now >= this.nextRoundAt) {
      this.phase = 'betting';
      this.nextRoundAt = null;
      this.fair = newFairSeed();
      this.openedAt = now;
      // Bets still riding? Then the dice go again; otherwise wait for someone to bet.
      this.rollAt = this.bets.size ? now + CRAPS_TIMING.bettingMs : null;
      this.publish();
    }
  }

  private roll(): void {
    const dice = craps.rollDice(createRng(this.fair.seed));
    const before = this.point;
    const returned: Record<string, number> = {};
    const lost: Record<string, number> = {};
    for (const [id, stake] of [...this.bets]) {
      const r = craps.resolveRoll(stake.bets, before, dice, this.working.get(id) ?? false);
      const decided = r.outcomes.filter((o) => o.result !== 'stay');
      if (decided.length) {
        // A winning bet that stays up wasn't settled: only its winnings count.
        const staked = decided.reduce((s, o) => s + (o.stays ? 0 : o.bet.amount), 0);
        const back = decided.reduce((s, o) => s + o.returned, 0);
        if (back > 0) this.setChips(stake.session, stake.session.chips + back);
        returned[id] = back;
        lost[id] = decided.filter((o) => o.result === 'lose').reduce((s, o) => s + o.bet.amount, 0);
        this.recordRound(stake.session, staked, back);
      }
      if (r.remaining.length) stake.bets = r.remaining;
      else this.bets.delete(id);
    }
    // The point moves the same way whether or not anyone had a bet.
    const { point, sevenOut } = craps.resolveRoll([], before, dice);
    this.point = point;
    this.lastRoll = { dice, point: before, sevenOut, returned, lost, ...this.fair };
    if (sevenOut) this.passDice();
    this.phase = 'rolling';
    this.rollAt = null;
    this.nextRoundAt = this.now() + CRAPS_TIMING.showResultMs;
    this.publish();
  }

  /** The dice move to the next seated player (after the current shooter's seat). */
  private passDice(): void {
    const n = this.seats.length;
    const from = this.shooter ? this.seats.indexOf(this.shooter) : -1;
    for (let k = 1; k <= n; k++) {
      const s = this.seats[(from + k) % n];
      if (s) {
        this.shooter = s;
        return;
      }
    }
    this.shooter = null;
  }

  viewFor(_viewerId: string): TableView {
    return { game: 'craps', state: this.view() };
  }

  private view(): CrapsView {
    return {
      phase: this.phase,
      seats: this.seats.map((x) => (x ? { id: x.id, name: x.name, chips: x.chips } : null)),
      limits: { min: this.layout.stakes.minBet, max: this.layout.stakes.maxBet },
      point: this.point,
      shooterId: this.shooter?.id ?? null,
      rollAt: this.rollAt,
      bets: Object.fromEntries([...this.bets].map(([id, { bets }]) => [id, bets])),
      working: Object.fromEntries(this.working),
      lastRoll: this.lastRoll,
      fairness: { commitment: this.fair.commitment },
    };
  }
}

/** Combine bets on the same spot (two pass line chips are one bigger pass line bet). */
function mergeBets(bets: craps.TableBet[]): craps.TableBet[] {
  const out: craps.TableBet[] = [];
  for (const b of bets) {
    const same = out.find((o) => craps.spotOf(o) === craps.spotOf(b));
    if (same) same.amount += b.amount;
    else out.push({ ...b });
  }
  return out;
}
