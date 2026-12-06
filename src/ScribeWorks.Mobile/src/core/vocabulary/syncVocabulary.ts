import type { RecordingsApi } from '../upload/RecordingsApi';
import type { VocabularyStore } from './VocabularyStore';

export interface SyncVocabularyDeps {
  api: Pick<RecordingsApi, 'getPhoneVocabulary'>;
  store: VocabularyStore;
  // The phone's own clock, as the label saved with the list.
  now: () => string;
}

// Fetches the merged vocabulary (C-V7) and saves it when its stamp differs from the stored one. A failed request
// (offline, server down) leaves the stored list as it is, as refreshMe does: the next occasion tries again.
export async function syncVocabulary({ api, store, now }: SyncVocabularyDeps): Promise<void> {
  let view;
  try {
    view = await api.getPhoneVocabulary();
  } catch {
    return;
  }
  const stored = await store.load();
  if (stored?.stamp === view.stamp) return;
  await store.save({ ...view, syncedAt: now() });
}
