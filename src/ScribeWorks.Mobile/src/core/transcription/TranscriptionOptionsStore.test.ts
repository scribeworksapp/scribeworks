import { describe, expect, it } from 'vitest';
import { createFakeSessionStore } from '../session/fakeSessionStore';
import { ApiFailure } from '../upload/RecordingsApi';
import type { TranscriptionOptions } from './TranscriptionApi';
import { createFakeTranscriptionApi, fakeOptionsOff } from './fakeTranscriptionApi';
import {
  createTranscriptionOptionsStore,
  type SavedTranscriptionOptions,
} from './TranscriptionOptionsStore';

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

  it('a server without the endpoint offers nothing, and the read does not fail', async () => {
    const { api, store } = setup();
    await store.refresh();
    api.failWith = new ApiFailure('client', 404);

    await store.refresh();

    expect(store.get()).toBeNull();
  });

  it('a read for the earlier sign-in does not disturb the one that replaced it', async () => {
    const session = createFakeSessionStore();
    const answers: ((options: TranscriptionOptions) => void)[] = [];
    const api = {
      ...createFakeTranscriptionApi(),
      getOptions: () => new Promise<TranscriptionOptions>((resolve) => answers.push(resolve)),
    };
    const store = createTranscriptionOptionsStore(api, session);
    store.subscribe(() => undefined);
    const me = { id: 'u1' } as never;
    const first = store.refresh();
    await session.set({ serverUrl: 'https://one.example', secret: 'b', deviceId: 'd', me });
    expect(answers).toHaveLength(2);

    answers[0]!({ ...fakeOptionsOff, serverHost: 'earlier' });
    await first;
    expect(store.get()).toBeNull();
    const second = store.refresh();
    expect(answers).toHaveLength(2);

    answers[1]!({ ...fakeOptionsOff, serverHost: 'now' });
    await second;
    expect(store.get()?.serverHost).toBe('now');
  });

  describe('kept between runs of the app', () => {
    const me = {
      signedIn: true,
      name: null,
      email: null,
      photoUrl: null,
      state: 'approved' as const,
      isAdmin: false,
    };
    const signedIn = (deviceId: string, secret = 's') =>
      createFakeSessionStore({
        serverUrl: 'https://one.example',
        secret,
        deviceId,
        me,
      });
    const disk = () => {
      let saved: SavedTranscriptionOptions | null = null;
      return {
        load: async () => saved,
        save: async (next: SavedTranscriptionOptions | null) => void (saved = next),
        text: () => JSON.stringify(saved),
      };
    };

    it('has the last options after a restart with no connection, and saves no secret', async () => {
      const port = disk();
      const api = createFakeTranscriptionApi();
      await createTranscriptionOptionsStore(api, signedIn('d1', 'secret-1'), port).refresh();
      expect(port.text()).not.toContain('secret-1');

      api.failWith = new ApiFailure('offline');
      const restarted = createTranscriptionOptionsStore(api, signedIn('d1', 'secret-1'), port);
      await Promise.all([restarted.ready(), restarted.refresh()]);

      expect(restarted.get()?.models).toHaveLength(2);
    });

    it('finds a session that a locked phone could not read at the start', async () => {
      const port = disk();
      const api = createFakeTranscriptionApi();
      const session = signedIn('d1');
      await createTranscriptionOptionsStore(api, session, port).refresh();
      let locked = true;
      const store = createTranscriptionOptionsStore(
        api,
        { ...session, get: () => (locked ? null : session.get()) },
        port,
      );
      await store.ready();
      expect(store.get()).toBeNull();

      locked = false;
      await store.ready();

      expect(store.get()?.models).toHaveLength(2);
    });

    it('gives another person nothing', async () => {
      const port = disk();
      const api = createFakeTranscriptionApi();
      await createTranscriptionOptionsStore(api, signedIn('d1'), port).refresh();

      const other = createTranscriptionOptionsStore(api, signedIn('d2'), port);
      await other.ready();

      expect(other.get()).toBeNull();
    });

    it('never replaces what the server has just answered', async () => {
      const api = createFakeTranscriptionApi();
      let finishLoad: (saved: SavedTranscriptionOptions) => void = () => undefined;
      const store = createTranscriptionOptionsStore(api, signedIn('d1'), {
        load: () => new Promise((resolve) => (finishLoad = resolve)),
        save: async () => undefined,
      });
      await store.refresh();
      finishLoad({ owner: 'https://one.example|d1', options: fakeOptionsOff });
      await store.ready();

      expect(store.get()?.shown).toBe(true);
    });

    it('a file that cannot be read is the same as none', async () => {
      const store = createTranscriptionOptionsStore(createFakeTranscriptionApi(), signedIn('d1'), {
        load: async () => JSON.parse('{') as null,
        save: async () => undefined,
      });
      await store.ready();
      expect(store.get()).toBeNull();
    });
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
