import { nearestFreeSeat, sha256HexSync } from '@chip-chums/shared';
import { randomHex } from '../random';
import type {
  ErrorCode,
  GameKind,
  TableAction,
  TableInfo,
  TableLayout,
  TableView,
} from '@chip-chums/shared';
import type { PlayerAccount } from '../accounts/account';
import type { Lobby } from '../lobby';
import type { Session } from '../session';

export interface TableError {
  code: ErrorCode;
  message: string;
}

/** A provably fair seed: the commitment is published before the seed is used. */
export interface FairSeed {
  seed: string;
  commitment: string;
}

export function newFairSeed(): FairSeed {
  const seed = randomHex(16);
  return { seed, commitment: sha256HexSync(seed) };
}

/**
 * Base class for a game table inside a lobby.
 *
 * Handles seating and broadcasting; subclasses implement one game each by
 * driving the pure rules engine from @chip-chums/shared. All timing goes
 * through `update(now)`, called every server tick, so tables never schedule
 * their own timers and stay deterministic under test.
 */
export abstract class Table {
  readonly seats: Array<Session | null>;

  constructor(
    readonly layout: TableLayout,
    protected readonly lobby: Lobby,
    protected readonly now: () => number,
  ) {
    this.seats = new Array<Session | null>(layout.seats).fill(null);
  }

  get id(): string {
    return this.layout.id;
  }

  get game(): GameKind {
    return this.layout.game;
  }

  get seated(): Session[] {
    return this.seats.filter((s): s is Session => s !== null);
  }

  info(): TableInfo {
    return {
      id: this.id,
      game: this.game,
      name: this.layout.name,
      stakes: this.layout.stakes,
      seats: this.seats.length,
      occupants: this.seats.map((s) => s?.id ?? null),
    };
  }

  /** Sit in the free chair nearest where the player is standing. */
  sit(session: Session): TableError | null {
    const free = nearestFreeSeat(this.layout, (i) => this.seats[i] === null, session);
    if (free === -1) return { code: 'table_full', message: 'This table is full' };
    this.seats[free] = session;
    this.onSeatsChanged();
    return null;
  }

  stand(session: Session): void {
    const index = this.seats.indexOf(session);
    if (index === -1) return;
    this.seats[index] = null;
    this.onStand(session);
    this.onSeatsChanged();
  }

  /** Send every lobby member this table's state, filtered to what they may see. */
  publish(): void {
    for (const member of this.lobby.members.values()) {
      member.send({ type: 'tableState', tableId: this.id, ...this.viewFor(member.id) });
    }
  }

  /** Set a player's chips (their account tells them about it). */
  protected setChips(session: Session, chips: number): void {
    session.chips = chips;
  }

  /** Record a finished round in the player's stats. */
  protected recordRound(session: Session, staked: number, returned: number): void {
    if (staked > 0) session.account.recordRound(this.game, staked, returned);
  }

  /**
   * Chips this account has on the table right now that aren't in its wallet
   * (a Hold'em stack, a blackjack bet, a roulette bet). Saved with the
   * balance, so a crash mid-round can't make them vanish.
   */
  inPlay(_account: PlayerAccount): number {
    return 0;
  }

  abstract handleAction(session: Session, action: TableAction['action']): TableError | null;
  abstract update(now: number): void;
  /** This table's state as one viewer may see it, tagged with the game. */
  abstract viewFor(viewerId: string): TableView;
  protected onSeatsChanged(): void {}
  protected onStand(_session: Session): void {}
}

export const illegal = (message: string): TableError => ({ code: 'illegal_action', message });
