/**
 * Durable storage for accounts, using SQLite through Node's built-in
 * `node:sqlite` module (no native add-on to compile).
 *
 * Tokens are never stored: only their SHA-256 hash. Someone who copies the
 * database file still can't sign in as anyone, which is the same idea as
 * hashing passwords. (Tokens are long and random, so a fast hash is fine;
 * passwords would need a slow one like scrypt.)
 *
 * The schema is versioned with SQLite's `user_version` pragma and migrated in
 * order on startup, so an existing save file upgrades itself.
 */
import { DatabaseSync } from 'node:sqlite';
import type { Avatar, PlayerStats } from '@chip-chums/shared';

export interface AccountRow {
  id: string;
  name: string;
  avatar: Avatar | null;
  chips: number;
  cash: number;
  stats: PlayerStats;
  lastDailyDay: number;
}

export type LedgerKind = 'signup' | 'daily' | 'buyChips' | 'cashOut';

const MIGRATIONS: string[] = [
  // v1: accounts and a ledger of every chip or cash grant and exchange
  `CREATE TABLE accounts (
     id             TEXT PRIMARY KEY,
     token_hash     TEXT NOT NULL UNIQUE,
     name           TEXT NOT NULL,
     avatar         TEXT,
     chips          INTEGER NOT NULL CHECK (chips >= 0),
     cash           INTEGER NOT NULL CHECK (cash >= 0),
     stats          TEXT NOT NULL,
     last_daily_day INTEGER NOT NULL DEFAULT 0,
     created_at     INTEGER NOT NULL,
     last_seen_at   INTEGER NOT NULL
   );
   CREATE INDEX accounts_by_worth ON accounts (chips + cash DESC);
   CREATE TABLE ledger (
     id          INTEGER PRIMARY KEY,
     account_id  TEXT NOT NULL REFERENCES accounts (id),
     kind        TEXT NOT NULL,
     chips_delta INTEGER NOT NULL,
     cash_delta  INTEGER NOT NULL,
     at          INTEGER NOT NULL
   );
   CREATE INDEX ledger_by_account ON ledger (account_id, at);`,
];

interface RawRow {
  id: string;
  name: string;
  avatar: string | null;
  chips: number;
  cash: number;
  stats: string;
  last_daily_day: number;
}

const fromRaw = (r: RawRow): AccountRow => ({
  id: r.id,
  name: r.name,
  avatar: r.avatar ? (JSON.parse(r.avatar) as Avatar) : null,
  chips: r.chips,
  cash: r.cash,
  stats: JSON.parse(r.stats) as PlayerStats,
  lastDailyDay: r.last_daily_day,
});

export class AccountStore {
  private readonly db: DatabaseSync;

  /** `path` is a file, or ':memory:' for a throwaway database (tests). */
  constructor(path = ':memory:') {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA foreign_keys = ON');
    if (path !== ':memory:') this.db.exec('PRAGMA journal_mode = WAL');
    this.migrate();
  }

  get schemaVersion(): number {
    return (this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  }

  private migrate(): void {
    for (let v = this.schemaVersion; v < MIGRATIONS.length; v++) {
      this.transaction(() => {
        this.db.exec(MIGRATIONS[v]!);
        this.db.exec(`PRAGMA user_version = ${v + 1}`);
      });
    }
  }

  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  create(row: AccountRow, tokenHash: string, now: number): void {
    this.db
      .prepare(
        `INSERT INTO accounts (id, token_hash, name, avatar, chips, cash, stats, last_daily_day, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        tokenHash,
        row.name,
        row.avatar ? JSON.stringify(row.avatar) : null,
        row.chips,
        row.cash,
        JSON.stringify(row.stats),
        row.lastDailyDay,
        now,
        now,
      );
  }

  findByTokenHash(tokenHash: string): AccountRow | undefined {
    const raw = this.db
      .prepare(
        'SELECT id, name, avatar, chips, cash, stats, last_daily_day FROM accounts WHERE token_hash = ?',
      )
      .get(tokenHash) as RawRow | undefined;
    return raw && fromRaw(raw);
  }

  findById(id: string): AccountRow | undefined {
    const raw = this.db
      .prepare(
        'SELECT id, name, avatar, chips, cash, stats, last_daily_day FROM accounts WHERE id = ?',
      )
      .get(id) as RawRow | undefined;
    return raw && fromRaw(raw);
  }

  /** Save many accounts in one transaction (one disk sync instead of one per account). */
  saveMany(rows: readonly AccountRow[], now: number): void {
    if (!rows.length) return;
    const update = this.db.prepare(
      `UPDATE accounts SET name = ?, avatar = ?, chips = ?, cash = ?, stats = ?, last_daily_day = ?, last_seen_at = ?
       WHERE id = ?`,
    );
    this.transaction(() => {
      for (const r of rows) {
        update.run(
          r.name,
          r.avatar ? JSON.stringify(r.avatar) : null,
          r.chips,
          r.cash,
          JSON.stringify(r.stats),
          r.lastDailyDay,
          now,
          r.id,
        );
      }
    });
  }

  log(
    accountId: string,
    kind: LedgerKind,
    chipsDelta: number,
    cashDelta: number,
    at: number,
  ): void {
    this.db
      .prepare(
        'INSERT INTO ledger (account_id, kind, chips_delta, cash_delta, at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(accountId, kind, chipsDelta, cashDelta, at);
  }

  ledger(accountId: string): Array<{ kind: LedgerKind; chipsDelta: number; cashDelta: number }> {
    return (
      this.db
        .prepare(
          'SELECT kind, chips_delta, cash_delta FROM ledger WHERE account_id = ? ORDER BY id',
        )
        .all(accountId) as Array<{ kind: LedgerKind; chips_delta: number; cash_delta: number }>
    ).map((r) => ({ kind: r.kind, chipsDelta: r.chips_delta, cashDelta: r.cash_delta }));
  }

  /** Richest accounts by chips + cash. */
  leaderboard(limit: number): Array<{ id: string; name: string; worth: number }> {
    return this.db
      .prepare(
        'SELECT id, name, chips + cash AS worth FROM accounts ORDER BY chips + cash DESC, created_at LIMIT ?',
      )
      .all(limit) as Array<{ id: string; name: string; worth: number }>;
  }

  close(): void {
    this.db.close();
  }
}
