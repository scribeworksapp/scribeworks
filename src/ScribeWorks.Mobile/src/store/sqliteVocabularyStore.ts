import type { VocabularyStore } from '../core/vocabulary/VocabularyStore';
import type { PhoneVocabularyView, StoredVocabulary } from '../core/vocabulary/types';
import { migrate } from './migrations';
import type { SqlDb } from './SqlDb';

interface Row {
  synced_at: string;
  view_json: string;
}

// The last synced vocabulary in the app's database, so the list and the hotwords work offline.
export function createSqliteVocabularyStore(db: SqlDb): VocabularyStore {
  const ready = migrate(db);
  return {
    async load() {
      await ready;
      const rows = await db.all<Row>('SELECT synced_at, view_json FROM vocabulary WHERE id = 1');
      const row = rows[0];
      if (!row) return null;
      return { ...(JSON.parse(row.view_json) as PhoneVocabularyView), syncedAt: row.synced_at };
    },
    async save(vocabulary: StoredVocabulary) {
      await ready;
      const { syncedAt, ...view } = vocabulary;
      await db.run(
        `INSERT INTO vocabulary (id, stamp, synced_at, view_json) VALUES (1, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET stamp = excluded.stamp, synced_at = excluded.synced_at, view_json = excluded.view_json`,
        [view.stamp, syncedAt, JSON.stringify(view)],
      );
    },
  };
}
