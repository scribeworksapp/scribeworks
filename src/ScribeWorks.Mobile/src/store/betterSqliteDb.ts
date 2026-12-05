import Database from 'better-sqlite3';
import { inTransaction, type SqlDb } from './SqlDb';

// For Vitest: a file path reopens the same database, ':memory:' is a fresh one.
export function createBetterSqliteDb(path = ':memory:'): SqlDb & { close(): void } {
  const db = new Database(path);
  const db_: SqlDb & { close(): void } = {
    exec: async (sql) => void db.exec(sql),
    run: async (sql, params = []) => void db.prepare(sql).run(...params),
    all: async <T>(sql: string, params: (string | number | null)[] = []) =>
      db.prepare(sql).all(...params) as T[],
    transaction: (fn) => inTransaction(db_, fn),
    close: () => void db.close(),
  };
  return db_;
}
