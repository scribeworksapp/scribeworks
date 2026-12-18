import { describe, expect, it } from 'vitest';
import { createFakeSessionStore } from '../session/fakeSessionStore';
import { ApiFailure } from '../upload/RecordingsApi';
import { createFakeTranscriptionApi, fakeOptionsOff } from './fakeTranscriptionApi';
import { createTranscriptionOptionsStore } from './TranscriptionOptionsStore';

function setup() {
  const api = createFakeTranscriptionApi();
  const session = createFakeSessionStore();
  return { api, session, store: createTranscriptionOptionsStore(api, session) };
}

describe('TranscriptionOptionsStore', () => {
  it('is empty until the server answers, then holds the options and tells subscribers', async () => {
    const { store } = setup();
    let calls = 0;
    store.subscribe(() => calls++);
    expect(store.get()).toBeNull();

    await store.refresh();

    expect(store.get()?.models).toHaveLength(2);
    expect(calls).toBe(1);
  });

  it('keeps the last view when a refresh fails offline', async () => {
    const { api, store } = setup();
    await store.refresh();
    const before = store.get();

    api.failWith = new ApiFailure('offline');
    await store.refresh();

    expect(store.get()).toBe(before);
  });

  it('a failure that is not about the network surfaces', async () => {
    const { api, store } = setup();
    api.failWith = new ApiFailure('client', 400);
    await expect(store.refresh()).rejects.toBeInstanceOf(ApiFailure);
  });

  it('follows the server when it turns server transcription off', async () => {
    const { api, store } = setup();
    await store.refresh();
    api.options = fakeOptionsOff;
    await store.refresh();
    expect(store.get()?.shown).toBe(false);
  });

  it('forgets the options when the person signs in as someone else', async () => {
    const { session, store } = setup();
    await session.set({
      serverUrl: 'https://one.example',
      secret: 'a',
      deviceId: 'd',
      me: { id: 'u1' } as never,
    });
    await store.refresh();
    expect(store.get()).not.toBeNull();

    await session.set({
      serverUrl: 'https://one.example',
      secret: 'b',
      deviceId: 'd',
      me: { id: 'u2' } as never,
    });

    expect(store.get()).toBeNull();
  });
});
