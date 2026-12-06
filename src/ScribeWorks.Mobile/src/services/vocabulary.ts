import { AppState } from 'react-native';
import type { SessionStore } from '../core/session/SessionStore';
import type { RecordingsApi } from '../core/upload/RecordingsApi';
import type { VocabularyStore } from '../core/vocabulary/VocabularyStore';
import { syncVocabulary } from '../core/vocabulary/syncVocabulary';
import { createSqliteVocabularyStore } from '../store/sqliteVocabularyStore';
import { appDb } from './appDb';

export function createVocabularyStore(): VocabularyStore {
  return createSqliteVocabularyStore(appDb());
}

// The sync the services object offers (P2 and P3 call it after saving a word). It also runs on the occasions the app
// refreshes `me`: now if signed in, at each sign-in, and each time the app comes back to the foreground. Signed out,
// there is nothing to fetch.
export function createVocabularySync(
  session: SessionStore,
  api: RecordingsApi,
  store: VocabularyStore,
): () => Promise<void> {
  // Best effort, like refreshMe: any failure leaves the stored list as it is and the next occasion tries again.
  const sync = async () => {
    try {
      if (!session.get()) return;
      await syncVocabulary({ api, store, now: () => new Date().toISOString() });
    } catch {
      // Nothing to do: see above.
    }
  };
  session.subscribe(() => void sync());
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void sync();
  });
  void sync();
  return sync;
}
