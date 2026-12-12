/**
 * An in-memory account store. Tests use it as a throwaway database, and
 * offline play uses it inside a Web Worker (where there's no SQLite): after
 * each save it hands a JSON snapshot to `onChange`, which the page keeps in
 * localStorage and passes back in next time.
 */
import type { AccountRow, AccountStore, LedgerEntry, LedgerKind } from './types';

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
}

/** Ledger entries kept in a snapshot (offline saves shouldn't grow forever). */
const MAX_LEDGER = 500;

const clone = <T>(value: T): T => structuredClone(value);

export class MemoryAccountStore implements AccountStore {
  private readonly accounts = new Map<string, StoredAccount>();
  private readonly byToken = new Map<string, string>();
  private ledgerRows: MemorySnapshot['ledger'] = [];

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

  snapshot(): MemorySnapshot {
    return {
      version: 1,
      accounts: clone([...this.accounts.values()]),
      ledger: clone(this.ledgerRows),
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
