import { createHash, randomBytes } from 'node:crypto';
import type {
  ErrorCode,
  GameKind,
  TableAction,
  TableInfo,
  TableLayout,
  TableView,
} from '@chip-chums/shared';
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
  const seed = randomBytes(16).toString('hex');
  return { seed, commitment: createHash('sha256').update(seed).digest('hex') };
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

  sit(session: Session): TableError | null {
    const free = this.seats.indexOf(null);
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

  protected setChips(session: Session, chips: number): void {
    if (session.chips === chips) return;
    session.chips = chips;
    session.send({ type: 'chips', chips });
  }

  abstract handleAction(session: Session, action: TableAction['action']): TableError | null;
  abstract update(now: number): void;
  /** This table's state as one viewer may see it, tagged with the game. */
  abstract viewFor(viewerId: string): TableView;
  protected onSeatsChanged(): void {}
  protected onStand(_session: Session): void {}
}

export const illegal = (message: string): TableError => ({ code: 'illegal_action', message });
