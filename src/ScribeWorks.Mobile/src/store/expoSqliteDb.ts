import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { inTransaction, type SqlDb } from './SqlDb';

// The app's database, opened on first use.
export function createExpoSqliteDb(name = 'scribeworks.db'): SqlDb {
  let opened: Promise<SQLiteDatabase> | null = null;
  const open = () => (opened ??= openDatabaseAsync(name));
  const db: SqlDb = {
    exec: async (sql) => (await open()).execAsync(sql),
    run: async (sql, params = []) => void (await (await open()).runAsync(sql, params)),
    all: async <T>(sql: string, params: (string | number | null)[] = []) =>
      (await open()).getAllAsync<T>(sql, params),
    transaction: (fn) => inTransaction(db, fn),
  };
  return db;
}
