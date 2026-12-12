import { describe, expect, it } from 'vitest';
import { GameServer } from '../gameServer';
import { FakeClient } from '../testUtils';
import { emptyStats } from './account';
import { MemoryAccountStore, type MemorySnapshot } from './memoryStore';
import type { AccountRow } from './types';

const row = (id: string, chips: number, cash = 0): AccountRow => ({
  id,
  name: id,
  avatar: null,
  chips,
  cash,
  stats: emptyStats(),
  lastDailyDay: 0,
});

describe('MemoryAccountStore', () => {
  it('keeps extra device tokens through a save and reload', () => {
    let saved: MemorySnapshot | null = null;
    const store = new MemoryAccountStore(null, (snap) => (saved = snap));
    store.create(row('a', 100), 'hash-a', 1);
    store.addToken('a', 'hash-b', 2);
    expect(() => store.addToken('a', 'hash-b', 3)).toThrow(); // a token belongs to one device
    const back = new MemoryAccountStore(saved);
    expect(back.findByTokenHash('hash-b')).toMatchObject({ id: 'a', chips: 100 });
    expect(back.findByTokenHash('hash-a')).toMatchObject({ id: 'a' });
  });

  it('finds accounts by token hash and id, and returns copies', () => {
    const store = new MemoryAccountStore();
    store.create(row('a', 100), 'hash-a', 1);
    const found = store.findByTokenHash('hash-a')!;
    found.chips = 999_999;
    expect(store.findById('a')!.chips).toBe(100);
    expect(store.findByTokenHash('nope')).toBeUndefined();
  });

  it('refuses negative balances, all or nothing', () => {
    const store = new MemoryAccountStore();
    store.create(row('a', 100), 'h1', 1);
    store.create(row('b', 100), 'h2', 1);
    expect(() => store.saveMany([row('a', 50), row('b', -1)], 2)).toThrow(/CHECK/);
    expect(store.findById('a')!.chips).toBe(100);
  });

  it('ranks by chips + cash, oldest first on ties', () => {
    const store = new MemoryAccountStore();
    store.create(row('old', 500, 500), 'h1', 1);
    store.create(row('rich', 5000), 'h2', 2);
    store.create(row('new', 1000), 'h3', 3);
    expect(store.leaderboard(2).map((e) => e.id)).toEqual(['rich', 'old']);
  });

  it('restores from the snapshot it reports after each change', () => {
    let saved: MemorySnapshot | null = null;
    const store = new MemoryAccountStore(null, (s) => (saved = s));
    store.create(row('a', 100), 'h1', 1);
    store.log('a', 'signup', 100, 0, 1);
    const reopened = new MemoryAccountStore(JSON.parse(JSON.stringify(saved)));
    expect(reopened.findByTokenHash('h1')!.chips).toBe(100);
    expect(reopened.ledger('a')).toEqual([{ kind: 'signup', chipsDelta: 100, cashDelta: 0 }]);
  });

  it('keeps a player’s chips across an offline "restart" of the game server', () => {
    let saved: MemorySnapshot | null = null;
    const server = new GameServer({ store: new MemoryAccountStore(null, (s) => (saved = s)) });
    const ann = new FakeClient(server).hello('Ann');
    const token = ann.last('welcome')!.token;
    ann.session.account.chips = 4321;
    server.shutdown();

    const again = new GameServer({ store: new MemoryAccountStore(saved) });
    const back = new FakeClient(again).hello('Ann', token);
    expect(back.last('welcome')).toMatchObject({ chips: 4321, isNew: false });
  });
});
