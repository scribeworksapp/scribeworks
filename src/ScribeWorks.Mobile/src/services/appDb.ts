import { createExpoSqliteDb } from '../store/expoSqliteDb';
import type { SqlDb } from '../store/SqlDb';

let db: SqlDb | null = null;

// One database object per app: the recordings repo and the vocabulary store share it, and migrations run once on it.
export function appDb(): SqlDb {
  db ??= createExpoSqliteDb();
  return db;
}
