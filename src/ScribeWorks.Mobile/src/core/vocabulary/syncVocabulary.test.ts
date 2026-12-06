import { describe, expect, it } from 'vitest';
import { createFakeRecordingsApi } from '../upload/fakeUpload';
import { golden } from '../../upload/goldenShape';
import { createFakeVocabularyStore } from './fakeVocabularyStore';
import { syncVocabulary } from './syncVocabulary';
import type { PhoneVocabularyView } from './types';

const view = golden('vocabulary/phone.json') as PhoneVocabularyView;

describe('syncVocabulary', () => {
  it('syncVocabulary_WhenTheServerAnswers_ShouldStoreTheListAndStamp', async () => {
    const store = createFakeVocabularyStore();
    const api = createFakeRecordingsApi();
    api.phoneVocabulary = view;
    await syncVocabulary({ api, store, now: () => 'now-1' });
    expect(await store.load()).toEqual({ ...view, syncedAt: 'now-1' });
  });

  it('syncVocabulary_WhenTheStampIsUnchanged_ShouldSkipTheWrite', async () => {
    const store = createFakeVocabularyStore({ ...view, syncedAt: 'first' });
    let saves = 0;
    const save = store.save;
    store.save = async (v) => {
      saves++;
      await save(v);
    };
    const api = createFakeRecordingsApi();
    api.phoneVocabulary = { ...view, hotwords: ['ignored'] };
    await syncVocabulary({ api, store, now: () => 'second' });
    expect(saves).toBe(0);
    expect((await store.load())?.syncedAt).toBe('first');
  });

  it('syncVocabulary_WhenTheStampChanged_ShouldReplaceTheList', async () => {
    const store = createFakeVocabularyStore({ ...view, syncedAt: 'first' });
    const api = createFakeRecordingsApi();
    api.phoneVocabulary = { ...view, stamp: 'new', hotwords: ['Kubernetes'] };
    await syncVocabulary({ api, store, now: () => 'second' });
    expect(await store.load()).toMatchObject({
      stamp: 'new',
      hotwords: ['Kubernetes'],
      syncedAt: 'second',
    });
  });

  it('syncVocabulary_WhenTheServerIsUnreachable_ShouldKeepTheStoredList', async () => {
    const kept = { ...view, syncedAt: 'first' };
    const store = createFakeVocabularyStore(kept);
    const api = {
      getPhoneVocabulary: async () => {
        throw new Error('offline');
      },
    };
    await syncVocabulary({ api, store, now: () => 'second' });
    expect(await store.load()).toEqual(kept);
  });
});
