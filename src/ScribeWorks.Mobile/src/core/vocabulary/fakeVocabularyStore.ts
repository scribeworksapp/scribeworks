import type { VocabularyStore } from './VocabularyStore';
import type { StoredVocabulary } from './types';

export function createFakeVocabularyStore(
  initial: StoredVocabulary | null = null,
): VocabularyStore {
  let value = initial;
  return {
    load: async () => (value ? structuredClone(value) : null),
    save: async (vocabulary) => {
      value = structuredClone(vocabulary);
    },
  };
}
