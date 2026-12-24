/**
 * The accounts database, written once for any SQLite.
 *
 * Two engines run it:
 * - Node's built-in `node:sqlite` (the Docker server): SqliteAccountStore
 * - Cloudflare Durable Objects' built-in SQLite (the free hosted server):
 *   packages/edge
 *
 * Each engine supplies a small SqlDriver. The queries, migrations and the
 * token-hash rule live here. Tokens are never stored, only their SHA-256, so
 * a copied database can't be used to sign in. The schema is versioned and
 * migrates in order on startup.
 */
import type { Avatar, Garage, Home, PlayerStats } from '@chip-chums/shared';
import type { SportsBetStatus, SportsPick } from '@chip-chums/shared';
import type { AccountRow, AccountStore, LedgerEntry, LedgerKind, SportsBetRow } from './types';

export type SqlValue = string | number | null;

/** The few things the store needs from a SQLite engine. All calls are synchronous. */
export interface SqlDriver {
  /** Run SQL with no parameters (may hold several statements). */
  exec(sql: string): void;
  run(sql: string, ...params: SqlValue[]): void;
  get<T>(sql: string, ...params: SqlValue[]): T | undefined;
  all<T>(sql: string, ...params: SqlValue[]): T[];
  transaction<T>(fn: () => T): T;
  /** The schema version saved in the database (0 when new). */
  getVersion(): number;
  setVersion(version: number): void;
  close(): void;
}

export const MIGRATIONS: string[] = [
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
  // v2: extra sign-in tokens, one per device added with a transfer code
  `CREATE TABLE device_tokens (
     token_hash TEXT PRIMARY KEY,
     account_id TEXT NOT NULL REFERENCES accounts (id),
     created_at INTEGER NOT NULL
   );`,
  // v3: cars bought at the dealership, as JSON ({ cars, active })
  `ALTER TABLE accounts ADD COLUMN garage TEXT;`,
  // v4: each racer's best time on each track (the speedway boards)
  `CREATE TABLE race_bests (
     track      TEXT NOT NULL,
     account_id TEXT NOT NULL REFERENCES accounts (id),
     ms         INTEGER NOT NULL,
     at         INTEGER NOT NULL,
     PRIMARY KEY (track, account_id)
   );
   CREATE INDEX race_bests_by_time ON race_bests (track, ms, at);`,
  // v5: sports bets (on real games, settled when they finish), and a small cache for the
  // odds feed, so a restart doesn't spend the feed's allowance fetching them again
  `CREATE TABLE sports_bets (
     id         TEXT PRIMARY KEY,
     account_id TEXT NOT NULL REFERENCES accounts (id),
     placed_at  INTEGER NOT NULL,
     stake      INTEGER NOT NULL CHECK (stake > 0),
     picks      TEXT NOT NULL,
     status     TEXT NOT NULL,
     payout     INTEGER NOT NULL DEFAULT 0,
     settled_at INTEGER,
     seen       INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX sports_bets_by_status ON sports_bets (status);
   CREATE INDEX sports_bets_by_account ON sports_bets (account_id, placed_at);
   CREATE TABLE feed_cache (
     key  TEXT PRIMARY KEY,
     body TEXT NOT NULL,
     at   INTEGER NOT NULL
   );`,
  // v6: the house they've bought and what's in it, as JSON
  `ALTER TABLE accounts ADD COLUMN home TEXT;`,
];

interface RawBet {
  id: string;
  account_id: string;
  placed_at: number;
  stake: number;
  picks: string;
  status: string;
  payout: number;
  settled_at: number | null;
  seen: number;
}

const fromRawBet = (r: RawBet): SportsBetRow => ({
  id: r.id,
  accountId: r.account_id,
  placedAt: r.placed_at,
  stake: r.stake,
  picks: JSON.parse(r.picks) as SportsPick[],
  status: r.status as SportsBetStatus,
  payout: r.payout,
  settledAt: r.settled_at,
  seen: r.seen === 1,
});

const SELECT_BET =
  'SELECT id, account_id, placed_at, stake, picks, status, payout, settled_at, seen FROM sports_bets';

interface RawRow {
  id: string;
  name: string;
  avatar: string | null;
  chips: number;
  cash: number;
  stats: string;
  last_daily_day: number;
  garage: string | null;
  home: string | null;
}

const fromRaw = (r: RawRow): AccountRow => ({
  id: r.id,
  name: r.name,
  avatar: r.avatar ? (JSON.parse(r.avatar) as Avatar) : null,
  chips: r.chips,
  cash: r.cash,
  stats: JSON.parse(r.stats) as PlayerStats,
  lastDailyDay: r.last_daily_day,
  ...(r.garage ? { garage: JSON.parse(r.garage) as Garage } : {}),
  ...(r.home ? { home: JSON.parse(r.home) as Home } : {}),
});

const SELECT_ROW =
  'SELECT id, name, avatar, chips, cash, stats, last_daily_day, garage, home FROM accounts';

export class SqlAccountStore implements AccountStore {
  constructor(protected readonly db: SqlDriver) {
    for (let v = db.getVersion(); v < MIGRATIONS.length; v++) {
      db.transaction(() => {
        db.exec(MIGRATIONS[v]!);
        db.setVersion(v + 1);
      });
    }
  }

  get schemaVersion(): number {
    return this.db.getVersion();
  }

  create(row: AccountRow, tokenHash: string, now: number): void {
    this.db.run(
      `INSERT INTO accounts (id, token_hash, name, avatar, chips, cash, stats, last_daily_day, garage, home, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      tokenHash,
      row.name,
      row.avatar ? JSON.stringify(row.avatar) : null,
      row.chips,
      row.cash,
      JSON.stringify(row.stats),
      row.lastDailyDay,
      row.garage ? JSON.stringify(row.garage) : null,
      row.home ? JSON.stringify(row.home) : null,
      now,
      now,
    );
  }

  addToken(accountId: string, tokenHash: string, now: number): void {
    this.db.run(
      'INSERT INTO device_tokens (token_hash, account_id, created_at) VALUES (?, ?, ?)',
      tokenHash,
      accountId,
      now,
    );
  }

  findByTokenHash(tokenHash: string): AccountRow | undefined {
    const raw =
      this.db.get<RawRow>(`${SELECT_ROW} WHERE token_hash = ?`, tokenHash) ??
      this.db.get<RawRow>(
        `${SELECT_ROW} WHERE id = (SELECT account_id FROM device_tokens WHERE token_hash = ?)`,
        tokenHash,
      );
    return raw && fromRaw(raw);
  }

  findById(id: string): AccountRow | undefined {
    const raw = this.db.get<RawRow>(`${SELECT_ROW} WHERE id = ?`, id);
    return raw && fromRaw(raw);
  }

  /** Save many accounts in one transaction (one disk sync instead of one per account). */
  saveMany(rows: readonly AccountRow[], now: number): void {
    if (!rows.length) return;
    this.db.transaction(() => {
      for (const r of rows) {
        this.db.run(
          `UPDATE accounts SET name = ?, avatar = ?, chips = ?, cash = ?, stats = ?, last_daily_day = ?, garage = ?, home = ?, last_seen_at = ?
           WHERE id = ?`,
          r.name,
          r.avatar ? JSON.stringify(r.avatar) : null,
          r.chips,
          r.cash,
          JSON.stringify(r.stats),
          r.lastDailyDay,
          r.garage ? JSON.stringify(r.garage) : null,
          r.home ? JSON.stringify(r.home) : null,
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
    this.db.run(
      'INSERT INTO ledger (account_id, kind, chips_delta, cash_delta, at) VALUES (?, ?, ?, ?, ?)',
      accountId,
      kind,
      chipsDelta,
      cashDelta,
      at,
    );
  }

  ledger(accountId: string): LedgerEntry[] {
    return this.db
      .all<{ kind: LedgerKind; chips_delta: number; cash_delta: number }>(
        'SELECT kind, chips_delta, cash_delta FROM ledger WHERE account_id = ? ORDER BY id',
        accountId,
      )
      .map((r) => ({ kind: r.kind, chipsDelta: r.chips_delta, cashDelta: r.cash_delta }));
  }

  /** Richest accounts by chips + cash. */
  leaderboard(limit: number): Array<{ id: string; name: string; worth: number }> {
    return this.db.all<{ id: string; name: string; worth: number }>(
      'SELECT id, name, chips + cash AS worth FROM accounts ORDER BY chips + cash DESC, created_at LIMIT ?',
      limit,
    );
  }

  recordRaceTime(track: string, accountId: string, ms: number, at: number): void {
    // A slower time leaves the best as it was.
    this.db.run(
      `INSERT INTO race_bests (track, account_id, ms, at) VALUES (?, ?, ?, ?)
       ON CONFLICT (track, account_id) DO UPDATE SET ms = excluded.ms, at = excluded.at
       WHERE excluded.ms < race_bests.ms`,
      track,
      accountId,
      Math.round(ms),
      at,
    );
  }

  raceBests(track: string, limit: number): Array<{ id: string; name: string; ms: number }> {
    return this.db.all<{ id: string; name: string; ms: number }>(
      `SELECT a.id, a.name, r.ms FROM race_bests r JOIN accounts a ON a.id = r.account_id
       WHERE r.track = ? ORDER BY r.ms, r.at LIMIT ?`,
      track,
      limit,
    );
  }

  addSportsBet(b: SportsBetRow): void {
    this.db.run(
      `INSERT INTO sports_bets (id, account_id, placed_at, stake, picks, status, payout, settled_at, seen)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      b.id,
      b.accountId,
      b.placedAt,
      b.stake,
      JSON.stringify(b.picks),
      b.status,
      b.payout,
      b.settledAt,
      b.seen ? 1 : 0,
    );
  }

  openSportsBets(): SportsBetRow[] {
    return this.db.all<RawBet>(`${SELECT_BET} WHERE status = 'open'`).map(fromRawBet);
  }

  settleSportsBet(
    id: string,
    status: Exclude<SportsBetStatus, 'open'>,
    payout: number,
    at: number,
  ): void {
    this.db.run(
      `UPDATE sports_bets SET status = ?, payout = ?, settled_at = ? WHERE id = ? AND status = 'open'`,
      status,
      payout,
      at,
      id,
    );
  }

  unseenSportsBets(accountId: string): SportsBetRow[] {
    return this.db
      .all<RawBet>(
        `${SELECT_BET} WHERE account_id = ? AND status != 'open' AND seen = 0 ORDER BY settled_at`,
        accountId,
      )
      .map(fromRawBet);
  }

  markSportsBetsSeen(ids: readonly string[]): void {
    this.db.transaction(() => {
      for (const id of ids) this.db.run('UPDATE sports_bets SET seen = 1 WHERE id = ?', id);
    });
  }

  sportsBets(accountId: string, limit: number): SportsBetRow[] {
    return this.db
      .all<RawBet>(
        `${SELECT_BET} WHERE account_id = ? ORDER BY placed_at DESC LIMIT ?`,
        accountId,
        limit,
      )
      .map(fromRawBet);
  }

  getCache(key: string): { body: string; at: number } | undefined {
    return this.db.get<{ body: string; at: number }>(
      'SELECT body, at FROM feed_cache WHERE key = ?',
      key,
    );
  }

  putCache(key: string, body: string, at: number): void {
    this.db.run(
      `INSERT INTO feed_cache (key, body, at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET body = excluded.body, at = excluded.at`,
      key,
      body,
      at,
    );
  }

  close(): void {
    this.db.close();
  }
}
