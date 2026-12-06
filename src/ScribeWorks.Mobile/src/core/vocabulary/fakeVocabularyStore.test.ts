import { describe, expect, it } from 'vitest';
import { golden } from '../../upload/goldenShape';
import { createFakeVocabularyStore } from './fakeVocabularyStore';
import type { PhoneVocabularyView, StoredVocabulary } from './types';

describe('fakeVocabularyStore', () => {
  it('round-trips what was saved, and starts empty', async () => {
    const store = createFakeVocabularyStore();
    expect(await store.load()).toBeNull();

    const saved: StoredVocabulary = {
      ...(golden('vocabulary/phone.json') as PhoneVocabularyView),
      syncedAt: '2026-12-06T07:20:00+07:00',
    };
    await store.save(saved);

    expect(await store.load()).toEqual(saved);
  });

  it('keeps a copy, so a later change to the saved value does not leak in', async () => {
    const store = createFakeVocabularyStore();
    const saved: StoredVocabulary = {
      ...(golden('vocabulary/phone.json') as PhoneVocabularyView),
      syncedAt: 'a',
    };
    await store.save(saved);
    saved.hotwords.push('changed');

    expect((await store.load())?.hotwords).not.toContain('changed');
  });
});
