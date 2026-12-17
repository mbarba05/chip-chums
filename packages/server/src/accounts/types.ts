/**
 * What the account service needs from storage. Two implementations:
 * - SqliteAccountStore: the real server, a file on disk (node:sqlite)
 * - MemoryAccountStore: tests and offline play in the browser, where the
 *   whole store is saved as one JSON snapshot
 */
import type { Avatar, Garage, PlayerStats } from '@chip-chums/shared';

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
}

export type LedgerKind =
  | 'signup'
  | 'daily'
  | 'buyChips'
  | 'cashOut'
  | 'drink'
  | 'restyle'
  | 'buyCar'
  | 'food'
  | 'lottery'
  | 'race'
  | 'job';

export interface LedgerEntry {
  kind: LedgerKind;
  chipsDelta: number;
  cashDelta: number;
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
  close(): void;
}
