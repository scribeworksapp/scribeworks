import { randomUUID } from 'expo-crypto';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import { appDb } from './appDb';
import { createSqliteRepo } from '../store/sqliteRepo';

let repo: RecordingsRepo | null = null;

// One repo per app, so the services and the pipeline see the same rows.
export function createRepo(): RecordingsRepo {
  repo ??= createSqliteRepo(appDb(), {
    now: () => new Date().toISOString(),
    newId: randomUUID,
  });
  return repo;
}
