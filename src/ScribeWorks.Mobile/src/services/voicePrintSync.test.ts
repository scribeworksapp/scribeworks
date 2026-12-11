import { describe, expect, it } from 'vitest';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { Session } from '../core/session/SessionStore';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';
import { createFakeVoiceProfileApi } from '../core/voice/fakeVoiceProfileApi';
import type { StoredPrint } from '../core/voice/types';
import { createVoicePrintSync } from './voicePrintSync';

const signedIn: Session = {
  serverUrl: 'https://scribe.example',
  secret: 'swd_x',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'Sam',
    email: 'sam@example.com',
    photoUrl: null,
    state: 'approved',
    isAdmin: false,
  },
};

const held: StoredPrint = {
  version: 'v1',
  modelSha: 'abc',
  dim: 2,
  print: [0.6, 0.8],
  matchAt: 0.5,
  marginAt: 0.1,
  syncedAt: '2026-12-01T00:00:00.000Z',
};

describe('createVoicePrintSync', () => {
  it('a session clear empties the print store', async () => {
    const session = createFakeSessionStore(signedIn);
    const store = createFakeVoicePrintStore(held);
    createVoicePrintSync(session, createFakeVoiceProfileApi(), store);

    await session.clear();

    expect(await store.load()).toBeNull();
  });

  it('a null get() with no notify clears nothing', async () => {
    // A locked keychain reads as null without a sign-out, and nobody is told.
    const session = { ...createFakeSessionStore(signedIn), get: () => null };
    const store = createFakeVoicePrintStore(held);
    createVoicePrintSync(session, createFakeVoiceProfileApi(), store);

    expect(await store.load()).toEqual(held);
  });

  it('signed out, sync makes no request', async () => {
    const api = createFakeVoiceProfileApi();
    const sync = createVoicePrintSync(createFakeSessionStore(), api, createFakeVoicePrintStore());

    await sync();

    expect(api.phoneHaves).toEqual([]);
  });
});
