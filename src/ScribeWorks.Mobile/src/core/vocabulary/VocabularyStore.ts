import type { StoredVocabulary } from './types';

// Where the phone keeps the last synced vocabulary, so the list and its hint work offline.
export interface VocabularyStore {
  // Null until the first sync has saved something.
  load(): Promise<StoredVocabulary | null>;
  save(vocabulary: StoredVocabulary): Promise<void>;
}
