export type SqlValue = string | number | null;

// The few SQL calls the store needs, so the repo runs on expo-sqlite in the app and on better-sqlite3 in Vitest.
export interface SqlDb {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<void>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  // BEGIN ... COMMIT around fn, ROLLBACK when it throws. The caller serialises calls (the repo does).
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

export async function inTransaction<T>(db: Pick<SqlDb, 'exec'>, fn: () => Promise<T>): Promise<T> {
  await db.exec('BEGIN');
  try {
    const result = await fn();
    await db.exec('COMMIT');
    return result;
  } catch (error) {
    await db.exec('ROLLBACK');
    throw error;
  }
}
