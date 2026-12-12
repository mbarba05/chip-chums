/**
 * The accounts database on Node's built-in `node:sqlite` (no native add-on
 * to compile). Used by the Docker server; the queries live in sqlStore.ts.
 */
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { SqlAccountStore, type SqlDriver, type SqlValue } from './sqlStore';

function nodeDriver(db: DatabaseSync): SqlDriver {
  const args = (params: SqlValue[]) => params as SQLInputValue[];
  return {
    exec: (sql) => db.exec(sql),
    run: (sql, ...params) => void db.prepare(sql).run(...args(params)),
    get: <T>(sql: string, ...params: SqlValue[]) =>
      db.prepare(sql).get(...args(params)) as T | undefined,
    all: <T>(sql: string, ...params: SqlValue[]) => db.prepare(sql).all(...args(params)) as T[],
    transaction<T>(fn: () => T): T {
      db.exec('BEGIN');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    getVersion: () =>
      (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version,
    setVersion: (v) => db.exec(`PRAGMA user_version = ${Math.trunc(v)}`),
    close: () => db.close(),
  };
}

export class SqliteAccountStore extends SqlAccountStore {
  /** `path` is a file, or ':memory:' for a throwaway database (tests). */
  constructor(path = ':memory:') {
    const db = new DatabaseSync(path);
    db.exec('PRAGMA foreign_keys = ON');
    if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
    super(nodeDriver(db));
  }
}
