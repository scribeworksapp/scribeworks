import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import { createFakeRecordingsRepo } from '../core/recordings/fakeRecordingsRepo';

// TODO: replace with the SQLite-backed repo
export function createRepo(): RecordingsRepo {
  return createFakeRecordingsRepo();
}
