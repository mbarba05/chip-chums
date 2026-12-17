import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { emptyStats } from './account';
import { MemoryAccountStore } from './memoryStore';
import { SqliteAccountStore } from './sqliteStore';
import type { AccountRow, AccountStore, SportsBetRow } from './types';

const row = (id: string, name: string): AccountRow => ({
  id,
  name,
  avatar: null,
  chips: 0,
  cash: 0,
  stats: emptyStats(),
  lastDailyDay: 0,
});

const dirs: string[] = [];
const stores: AccountStore[] = [];
afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const engines: Array<[string, () => AccountStore]> = [
  [
    'SQLite',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'chip-chums-sports-'));
      dirs.push(dir);
      const s = new SqliteAccountStore(join(dir, 'test.db'));
      stores.push(s);
      return s;
    },
  ],
  ['memory', () => new MemoryAccountStore()],
];

const pick = {
  gameId: 'g1',
  side: 'away' as const,
  team: 'San Francisco 49ers',
  against: 'Los Angeles Chargers',
  price: -640,
  start: 5_000,
};
const bet = (id: string, accountId: string, placedAt: number): SportsBetRow => ({
  id,
  accountId,
  placedAt,
  stake: 100,
  picks: [pick],
  status: 'open',
  payout: 0,
  settledAt: null,
  seen: false,
});

describe.each(engines)('sports bets (%s)', (_, make) => {
  it('keeps bets open until settled, then until their player has been told', () => {
    const store = make();
    store.create(row('a', 'Ann'), 'ha', 0);
    store.create(row('b', 'Bo'), 'hb', 0);
    store.addSportsBet(bet('x', 'a', 10));
    store.addSportsBet(bet('y', 'a', 20));
    store.addSportsBet(bet('z', 'b', 30));
    expect(
      store
        .openSportsBets()
        .map((b) => b.id)
        .sort(),
    ).toEqual(['x', 'y', 'z']);
    expect(store.openSportsBets().find((b) => b.id === 'x')!.picks).toEqual([pick]);

    store.settleSportsBet('x', 'won', 115, 100);
    store.settleSportsBet('x', 'lost', 0, 200); // settled once only
    expect(
      store
        .openSportsBets()
        .map((b) => b.id)
        .sort(),
    ).toEqual(['y', 'z']);
    expect(store.unseenSportsBets('a')).toEqual([
      expect.objectContaining({ id: 'x', status: 'won', payout: 115, settledAt: 100, seen: false }),
    ]);
    expect(store.unseenSportsBets('b')).toEqual([]);
    store.markSportsBetsSeen(['x']);
    expect(store.unseenSportsBets('a')).toEqual([]);
    // Newest first, and only theirs.
    expect(store.sportsBets('a', 10).map((b) => b.id)).toEqual(['y', 'x']);
    expect(store.sportsBets('a', 1).map((b) => b.id)).toEqual(['y']);
  });

  it('caches a value by key, replacing it', () => {
    const store = make();
    expect(store.getCache('k')).toBeUndefined();
    store.putCache('k', 'one', 1);
    store.putCache('k', 'two', 2);
    expect(store.getCache('k')).toEqual({ body: 'two', at: 2 });
  });
});
