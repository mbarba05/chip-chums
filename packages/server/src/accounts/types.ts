/**
 * What the account service needs from storage. Two implementations:
 * - SqliteAccountStore: the real server, a file on disk (node:sqlite)
 * - MemoryAccountStore: tests and offline play in the browser, where the
 *   whole store is saved as one JSON snapshot
 */
import type {
  Avatar,
  Garage,
  Home,
  PlayerStats,
  SportsBet,
  SportsBetStatus,
} from '@chip-chums/shared';

export interface AccountRow {
  id: string;
  name: string;
  avatar: Avatar | null;
  chips: number;
  cash: number;
  stats: PlayerStats;
  lastDailyDay: number;
  /** Cars bought at the dealership (missing on accounts saved before cars). */
  garage?: Garage;
  /** Their house and what's in it (missing: they haven't bought one). */
  home?: Home;
}

export type LedgerKind =
  | 'signup'
  | 'daily'
  | 'buyChips'
  | 'cashOut'
  | 'drink'
  | 'restyle'
  | 'buyCar'
  | 'sellCar'
  | 'carWork'
  | 'aircraft'
  | 'boat'
  | 'food'
  | 'lottery'
  | 'race'
  | 'fine'
  | 'gun'
  | 'job'
  | 'mission'
  | 'sports'
  | 'range'
  | 'pier'
  | 'paintball'
  | 'gym'
  | 'home'
  | 'mod';

export interface LedgerEntry {
  kind: LedgerKind;
  chipsDelta: number;
  cashDelta: number;
}

/** A sports bet as saved: whose it is, and whether they've been told how it went. */
export interface SportsBetRow extends SportsBet {
  accountId: string;
  settledAt: number | null;
  /** Paid out and shown to the player (a settled bet waits for them to log in). */
  seen: boolean;
}

export interface AccountStore {
  create(row: AccountRow, tokenHash: string, now: number): void;
  findByTokenHash(tokenHash: string): AccountRow | undefined;
  findById(id: string): AccountRow | undefined;
  /** Let another token (a second device, via a transfer code) sign in to an account. */
  addToken(accountId: string, tokenHash: string, now: number): void;
  /** Save many accounts at once (one transaction where the store supports it). */
  saveMany(rows: readonly AccountRow[], now: number): void;
  log(accountId: string, kind: LedgerKind, chipsDelta: number, cashDelta: number, at: number): void;
  ledger(accountId: string): LedgerEntry[];
  /** Richest accounts by chips + cash, oldest first on ties. */
  leaderboard(limit: number): Array<{ id: string; name: string; worth: number }>;
  /**
   * A race finished in `ms` on a track: kept only if it beats this account's best there
   * (each racer has one time per track, their best).
   */
  recordRaceTime(track: string, accountId: string, ms: number, at: number): void;
  /** A track's fastest racers, one best time each, fastest first (earliest on ties). */
  raceBests(track: string, limit: number): Array<{ id: string; name: string; ms: number }>;
  /** A new sports bet (its stake already taken from the account). */
  addSportsBet(bet: SportsBetRow): void;
  /** Every bet still waiting on a game, everyone's. */
  openSportsBets(): SportsBetRow[];
  settleSportsBet(
    id: string,
    status: Exclude<SportsBetStatus, 'open'>,
    payout: number,
    at: number,
  ): void;
  /** An account's settled bets it hasn't been paid for and shown yet. */
  unseenSportsBets(accountId: string): SportsBetRow[];
  markSportsBetsSeen(ids: readonly string[]): void;
  /** An account's latest bets, newest first. */
  sportsBets(accountId: string, limit: number): SportsBetRow[];
  /** A small saved value, like the last odds fetched (so a restart doesn't fetch again). */
  getCache(key: string): { body: string; at: number } | undefined;
  putCache(key: string, body: string, at: number): void;
  close(): void;
}
