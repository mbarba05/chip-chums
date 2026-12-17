import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, type SqlValue } from '@chip-chums/server/portable';
import { durableSqlStore, type SqlStorageLike } from './durableStore';

/**
 * A stand-in for a Durable Object's storage, backed by real SQLite. Like
 * Cloudflare's, it refuses PRAGMA user_version, so the version table is used.
 */
function fakeStorage(db = new DatabaseSync(':memory:')): SqlStorageLike {
  return {
    sql: {
      exec(query: string, ...bindings: SqlValue[]) {
        if (/pragma\s+user_version/i.test(query)) throw new Error('not authorized');
        if (
          !bindings.length &&
          query
            .trim()
            .split(';')
            .filter((s) => s.trim()).length > 1
        ) {
          db.exec(query);
          return { toArray: () => [] };
        }
        const stmt = db.prepare(query);
        const rows = stmt.columns().length
          ? stmt.all(...(bindings as SQLInputValue[]))
          : (stmt.run(...(bindings as SQLInputValue[])), []);
        return { toArray: () => rows };
      },
    },
    transactionSync<T>(fn: () => T): T {
      db.exec('BEGIN');
      try {
        const r = fn();
        db.exec('COMMIT');
        return r;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

const stats = {
  roundsPlayed: 0,
  roundsByGame: {
    holdem: 0,
    blackjack: 0,
    roulette: 0,
    slots: 0,
    craps: 0,
    wheel: 0,
    horses: 0,
    plinko: 0,
  },
  biggestWin: 0,
  netWinnings: 0,
};
const row = (id: string, chips: number) => ({
  id,
  name: id,
  avatar: null,
  chips,
  cash: 0,
  stats,
  lastDailyDay: 0,
});

describe('Durable Object account store', () => {
  it('migrates once, tracking the version in a table', () => {
    const db = new DatabaseSync(':memory:');
    const store = durableSqlStore(fakeStorage(db));
    expect(store.schemaVersion).toBe(MIGRATIONS.length);
    store.create(row('a', 100), 'hash-a', 1);
    const again = durableSqlStore(fakeStorage(db)); // the object restarted
    expect(again.findByTokenHash('hash-a')).toMatchObject({ id: 'a', chips: 100 });
  });

  it('saves, ranks and keeps a ledger with the shared queries', () => {
    const store = durableSqlStore(fakeStorage());
    store.create(row('a', 100), 'h1', 1);
    store.create(row('b', 900), 'h2', 2);
    store.saveMany([row('a', 5000)], 3);
    store.log('a', 'buyChips', 50, -50, 3);
    expect(store.leaderboard(2).map((e) => [e.id, e.worth])).toEqual([
      ['a', 5000],
      ['b', 900],
    ]);
    expect(store.ledger('a')).toEqual([{ kind: 'buyChips', chipsDelta: 50, cashDelta: -50 }]);
  });

  it('rolls a whole save back if one row breaks the no-negative rule', () => {
    const store = durableSqlStore(fakeStorage());
    store.create(row('a', 100), 'h1', 1);
    store.create(row('b', 100), 'h2', 1);
    expect(() => store.saveMany([row('a', 1), row('b', -5)], 2)).toThrow();
    expect(store.findById('a')!.chips).toBe(100);
  });
});
