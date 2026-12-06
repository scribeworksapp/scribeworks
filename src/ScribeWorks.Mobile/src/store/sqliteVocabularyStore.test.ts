import { describe, expect, it } from 'vitest';
import { golden } from '../upload/goldenShape';
import type { PhoneVocabularyView, StoredVocabulary } from '../core/vocabulary/types';
import { createBetterSqliteDb } from './betterSqliteDb';
import { createSqliteVocabularyStore } from './sqliteVocabularyStore';

const saved = (syncedAt: string): StoredVocabulary => ({
  ...(golden('vocabulary/phone.json') as PhoneVocabularyView),
  syncedAt,
});

describe('sqlite vocabulary store', () => {
  it('sqliteVocabularyStore_WhenNothingSaved_ShouldLoadNull', async () => {
    expect(await createSqliteVocabularyStore(createBetterSqliteDb()).load()).toBeNull();
  });

  it('sqliteVocabularyStore_WhenSavedTwice_ShouldKeepTheLastOne', async () => {
    const store = createSqliteVocabularyStore(createBetterSqliteDb());
    await store.save(saved('a'));
    await store.save(saved('b'));
    expect(await store.load()).toEqual(saved('b'));
  });
});
