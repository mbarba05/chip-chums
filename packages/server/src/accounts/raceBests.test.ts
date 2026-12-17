import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { emptyStats } from './account';
import { MemoryAccountStore, type MemorySnapshot } from './memoryStore';
import { SqliteAccountStore } from './sqliteStore';
import type { AccountRow, AccountStore } from './types';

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
      const dir = mkdtempSync(join(tmpdir(), 'chip-chums-bests-'));
      dirs.push(dir);
      const s = new SqliteAccountStore(join(dir, 'test.db'));
      stores.push(s);
      return s;
    },
  ],
  ['memory', () => new MemoryAccountStore()],
];

describe.each(engines)('race bests (%s store)', (_name, open) => {
  it('keeps one time per racer per track: a faster one replaces it, a slower one doesn’t', () => {
    const store = open();
    store.create(row('a', 'Ann'), 'ha', 1);
    store.create(row('b', 'Bo'), 'hb', 1);
    store.recordRaceTime('oval', 'a', 60_000, 10);
    store.recordRaceTime('oval', 'a', 65_000, 11); // slower: no change
    store.recordRaceTime('oval', 'b', 62_000, 12);
    expect(store.raceBests('oval', 5)).toEqual([
      { id: 'a', name: 'Ann', ms: 60_000 },
      { id: 'b', name: 'Bo', ms: 62_000 },
    ]);
    store.recordRaceTime('oval', 'b', 59_000, 13); // faster: replaces Bo's best, and leads
    expect(store.raceBests('oval', 5)).toEqual([
      { id: 'b', name: 'Bo', ms: 59_000 },
      { id: 'a', name: 'Ann', ms: 60_000 },
    ]);
    // Each track has its own board, and the board is cut to size.
    store.recordRaceTime('dirt', 'a', 90_000, 14);
    expect(store.raceBests('dirt', 5)).toEqual([{ id: 'a', name: 'Ann', ms: 90_000 }]);
    expect(store.raceBests('oval', 1)).toEqual([{ id: 'b', name: 'Bo', ms: 59_000 }]);
    expect(store.raceBests('ridge', 5)).toEqual([]);
  });

  it('breaks a tie in favor of whoever set the time first', () => {
    const store = open();
    store.create(row('a', 'Ann'), 'ha', 1);
    store.create(row('b', 'Bo'), 'hb', 1);
    store.recordRaceTime('oval', 'b', 60_000, 20);
    store.recordRaceTime('oval', 'a', 60_000, 30);
    expect(store.raceBests('oval', 5).map((r) => r.id)).toEqual(['b', 'a']);
  });
});

it('keeps race bests through an offline save and reload', () => {
  let saved: MemorySnapshot | null = null;
  const store = new MemoryAccountStore(null, (s) => (saved = s));
  store.create(row('a', 'Ann'), 'ha', 1);
  store.recordRaceTime('ridge', 'a', 120_000, 5);
  const back = new MemoryAccountStore(JSON.parse(JSON.stringify(saved)) as MemorySnapshot);
  expect(back.raceBests('ridge', 5)).toEqual([{ id: 'a', name: 'Ann', ms: 120_000 }]);
});
