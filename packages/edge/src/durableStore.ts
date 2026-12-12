/**
 * The accounts database on a Durable Object's built-in SQLite. The queries and
 * migrations are shared with the Node server (SqlAccountStore); this file only
 * adapts Cloudflare's synchronous SQL API to the SqlDriver interface.
 */
import { SqlAccountStore, type SqlDriver, type SqlValue } from '@chip-chums/server/portable';

/** The parts of DurableObjectStorage this needs (so tests can fake it). */
export interface SqlStorageLike {
  sql: {
    exec(query: string, ...bindings: SqlValue[]): { toArray(): unknown[] };
  };
  transactionSync<T>(fn: () => T): T;
}

export function durableSqlDriver(storage: SqlStorageLike): SqlDriver {
  const { sql } = storage;
  const rows = <T>(query: string, params: SqlValue[]) =>
    sql.exec(query, ...params).toArray() as T[];
  return {
    exec: (query) => void sql.exec(query),
    run: (query, ...params) => void sql.exec(query, ...params).toArray(),
    get: <T>(query: string, ...params: SqlValue[]) => rows<T>(query, params)[0],
    all: <T>(query: string, ...params: SqlValue[]) => rows<T>(query, params),
    transaction: (fn) => storage.transactionSync(fn),
    // Durable Objects don't allow PRAGMA user_version, so the version lives in a table.
    getVersion() {
      sql.exec('CREATE TABLE IF NOT EXISTS _schema (version INTEGER NOT NULL)');
      return rows<{ version: number }>('SELECT version FROM _schema', [])[0]?.version ?? 0;
    },
    setVersion(version) {
      sql.exec('DELETE FROM _schema');
      sql.exec('INSERT INTO _schema (version) VALUES (?)', version);
    },
    close: () => {},
  };
}

export const durableSqlStore = (storage: SqlStorageLike) =>
  new SqlAccountStore(durableSqlDriver(storage));
