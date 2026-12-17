/**
 * An in-memory account store. Tests use it as a throwaway database, and
 * offline play uses it inside a Web Worker (where there's no SQLite): after
 * each save it hands a JSON snapshot to `onChange`, which the page keeps in
 * localStorage and passes back in next time.
 */
import type { SportsBetStatus } from '@chip-chums/shared';
import type { AccountRow, AccountStore, LedgerEntry, LedgerKind, SportsBetRow } from './types';

interface StoredAccount {
  row: AccountRow;
  tokenHash: string;
  /** Tokens of other devices added with a transfer code. */
  devices?: string[];
  createdAt: number;
  lastSeenAt: number;
}

export interface MemorySnapshot {
  version: 1;
  accounts: StoredAccount[];
  ledger: Array<LedgerEntry & { accountId: string; at: number }>;
  /** Each racer's best time per track (missing in saves from before the boards kept them). */
  raceBests?: RaceBest[];
}

interface RaceBest {
  track: string;
  accountId: string;
  ms: number;
  at: number;
}

/** Ledger entries kept in a snapshot (offline saves shouldn't grow forever). */
const MAX_LEDGER = 500;

const clone = <T>(value: T): T => structuredClone(value);

export class MemoryAccountStore implements AccountStore {
  private readonly accounts = new Map<string, StoredAccount>();
  private readonly byToken = new Map<string, string>();
  private ledgerRows: MemorySnapshot['ledger'] = [];
  /** "track:account" → that racer's best there. */
  private readonly bests = new Map<string, RaceBest>();
  /** Sports bets and the feed cache: kept for the session only (offline play has no feed). */
  private readonly bets = new Map<string, SportsBetRow>();
  private readonly cache = new Map<string, { body: string; at: number }>();

  constructor(
    snapshot?: MemorySnapshot | null,
    private readonly onChange?: (snapshot: MemorySnapshot) => void,
  ) {
    if (snapshot?.version !== 1) return;
    for (const a of snapshot.accounts) {
      this.accounts.set(a.row.id, clone(a));
      this.byToken.set(a.tokenHash, a.row.id);
      for (const t of a.devices ?? []) this.byToken.set(t, a.row.id);
    }
    this.ledgerRows = clone(snapshot.ledger);
    for (const b of snapshot.raceBests ?? []) this.bests.set(`${b.track}:${b.accountId}`, { ...b });
  }

  create(row: AccountRow, tokenHash: string, now: number): void {
    if (this.accounts.has(row.id) || this.byToken.has(tokenHash)) {
      throw new Error('Account already exists');
    }
    assertBalance(row);
    this.accounts.set(row.id, { row: clone(row), tokenHash, createdAt: now, lastSeenAt: now });
    this.byToken.set(tokenHash, row.id);
    this.changed();
  }

  addToken(accountId: string, tokenHash: string, _now?: number): void {
    const a = this.accounts.get(accountId);
    if (!a || this.byToken.has(tokenHash)) throw new Error('Cannot add that token');
    (a.devices ??= []).push(tokenHash);
    this.byToken.set(tokenHash, accountId);
    this.changed();
  }

  findByTokenHash(tokenHash: string): AccountRow | undefined {
    const id = this.byToken.get(tokenHash);
    return id === undefined ? undefined : this.findById(id);
  }

  findById(id: string): AccountRow | undefined {
    const a = this.accounts.get(id);
    return a && clone(a.row);
  }

  saveMany(rows: readonly AccountRow[], now: number): void {
    if (!rows.length) return;
    rows.forEach(assertBalance); // all or nothing, like a transaction
    for (const r of rows) {
      const a = this.accounts.get(r.id);
      if (!a) continue;
      a.row = clone(r);
      a.lastSeenAt = now;
    }
    this.changed();
  }

  log(
    accountId: string,
    kind: LedgerKind,
    chipsDelta: number,
    cashDelta: number,
    at: number,
  ): void {
    this.ledgerRows.push({ accountId, kind, chipsDelta, cashDelta, at });
    if (this.ledgerRows.length > MAX_LEDGER)
      this.ledgerRows.splice(0, this.ledgerRows.length - MAX_LEDGER);
    this.changed();
  }

  ledger(accountId: string): LedgerEntry[] {
    return this.ledgerRows
      .filter((e) => e.accountId === accountId)
      .map(({ kind, chipsDelta, cashDelta }) => ({ kind, chipsDelta, cashDelta }));
  }

  leaderboard(limit: number): Array<{ id: string; name: string; worth: number }> {
    return [...this.accounts.values()]
      .sort(
        (a, b) =>
          b.row.chips + b.row.cash - (a.row.chips + a.row.cash) || a.createdAt - b.createdAt,
      )
      .slice(0, limit)
      .map((a) => ({ id: a.row.id, name: a.row.name, worth: a.row.chips + a.row.cash }));
  }

  recordRaceTime(track: string, accountId: string, ms: number, at: number): void {
    const key = `${track}:${accountId}`;
    const best = this.bests.get(key);
    if (best && best.ms <= ms) return;
    this.bests.set(key, { track, accountId, ms: Math.round(ms), at });
    this.changed();
  }

  raceBests(track: string, limit: number): Array<{ id: string; name: string; ms: number }> {
    return [...this.bests.values()]
      .filter((b) => b.track === track && this.accounts.has(b.accountId))
      .sort((a, b) => a.ms - b.ms || a.at - b.at)
      .slice(0, limit)
      .map((b) => ({ id: b.accountId, name: this.accounts.get(b.accountId)!.row.name, ms: b.ms }));
  }

  addSportsBet(bet: SportsBetRow): void {
    if (this.bets.has(bet.id)) throw new Error('UNIQUE constraint failed: sports_bets.id');
    this.bets.set(bet.id, clone(bet));
  }

  openSportsBets(): SportsBetRow[] {
    return [...this.bets.values()].filter((b) => b.status === 'open').map(clone);
  }

  settleSportsBet(
    id: string,
    status: Exclude<SportsBetStatus, 'open'>,
    payout: number,
    at: number,
  ): void {
    const bet = this.bets.get(id);
    if (!bet || bet.status !== 'open') return;
    Object.assign(bet, { status, payout, settledAt: at });
  }

  unseenSportsBets(accountId: string): SportsBetRow[] {
    return [...this.bets.values()]
      .filter((b) => b.accountId === accountId && b.status !== 'open' && !b.seen)
      .sort((a, b) => (a.settledAt ?? 0) - (b.settledAt ?? 0))
      .map(clone);
  }

  markSportsBetsSeen(ids: readonly string[]): void {
    for (const id of ids) {
      const bet = this.bets.get(id);
      if (bet) bet.seen = true;
    }
  }

  sportsBets(accountId: string, limit: number): SportsBetRow[] {
    return [...this.bets.values()]
      .filter((b) => b.accountId === accountId)
      .sort((a, b) => b.placedAt - a.placedAt)
      .slice(0, limit)
      .map(clone);
  }

  getCache(key: string): { body: string; at: number } | undefined {
    const c = this.cache.get(key);
    return c && { ...c };
  }

  putCache(key: string, body: string, at: number): void {
    this.cache.set(key, { body, at });
  }

  snapshot(): MemorySnapshot {
    return {
      version: 1,
      accounts: clone([...this.accounts.values()]),
      ledger: clone(this.ledgerRows),
      raceBests: [...this.bests.values()].map((b) => ({ ...b })),
    };
  }

  close(): void {}

  private changed(): void {
    this.onChange?.(this.snapshot());
  }
}

/** The same guarantee the SQLite CHECK constraints give. */
function assertBalance(row: AccountRow): void {
  if (row.chips < 0 || row.cash < 0) throw new Error('CHECK constraint failed: negative balance');
}
