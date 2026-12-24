import {
  emptyGarage,
  type Avatar,
  type GameKind,
  type Garage,
  type Home,
  type PlayerStats,
  type ServerMessage,
} from '@chip-chums/shared';

export function emptyStats(): PlayerStats {
  return {
    roundsPlayed: 0,
    roundsByGame: {
      holdem: 0,
      blackjack: 0,
      roulette: 0,
      slots: 0,
      craps: 0,
      wheel: 0,
      horses: 0,
      plinko: 0,
    },
    biggestWin: 0,
    netWinnings: 0,
  };
}

/**
 * A player's balances and stats while the server is running.
 *
 * Balances belong to the ACCOUNT, not the connection: if a player drops out
 * mid-hand and reconnects, the new session gets this same object, so a payout
 * that lands after the disconnect still reaches them. Every change marks the
 * account dirty (it's written to the database in batches) and sends the
 * current owner a `wallet` message, so no code path can forget to.
 *
 * Accounts with a null id are temporary: NPC patrons, and players before
 * they've said hello. They're never saved.
 */
export class PlayerAccount {
  /** The connection currently playing this account, if any. */
  owner: { send(message: ServerMessage): void } | null = null;
  /** Changed since it was last saved. */
  dirty = false;
  /** Cars bought at the dealership. */
  garage: Garage = emptyGarage();
  /** Their house, if they've bought one. */
  home: Home | null = null;
  private _chips: number;
  private _cash: number;

  constructor(
    readonly id: string | null,
    chips: number,
    cash: number,
    public name = '',
    public avatar: Avatar | null = null,
    readonly stats: PlayerStats = emptyStats(),
    /** UTC day the daily bonus was last granted. */
    public lastDailyDay = 0,
  ) {
    this._chips = chips;
    this._cash = cash;
  }

  get chips(): number {
    return this._chips;
  }

  set chips(value: number) {
    this.setWallet(value, this._cash);
  }

  get cash(): number {
    return this._cash;
  }

  set cash(value: number) {
    this.setWallet(this._chips, value);
  }

  /** Change both balances at once (one wallet message). */
  setWallet(chips: number, cash: number): void {
    if (!Number.isInteger(chips) || !Number.isInteger(cash) || chips < 0 || cash < 0) {
      throw new Error(`Invalid wallet: ${chips} chips, ${cash} cash`);
    }
    if (chips === this._chips && cash === this._cash) return;
    this._chips = chips;
    this._cash = cash;
    this.dirty = true;
    this.owner?.send({ type: 'wallet', chips, cash });
  }

  /** Record one finished round: what went in and what came back. */
  recordRound(game: GameKind, staked: number, returned: number): void {
    const profit = returned - staked;
    this.stats.roundsPlayed++;
    // Saved stats from before a game existed have no count for it yet.
    this.stats.roundsByGame[game] = (this.stats.roundsByGame[game] ?? 0) + 1;
    this.stats.netWinnings += profit;
    this.stats.biggestWin = Math.max(this.stats.biggestWin, profit);
    this.dirty = true;
  }

  markDirty(): void {
    this.dirty = true;
  }
}
