import { describe, expect, it } from 'vitest';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createFakeAuthHeaderSource } from './fakeAuthHeaderSource';
import { authHeaderSourceContract } from './authHeaderSourceContract';

const session = {
  serverUrl: 'https://scribe.example',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'Sam',
    email: 'sam@example.com',
    photoUrl: null,
    state: 'approved',
    isAdmin: false,
  },
} as const;

describe('authHeaderSourceContract', () => {
  it('fakeAuthHeaderSource satisfies C-E6', async () => {
    expect(
      await authHeaderSourceContract((signedIn) =>
        createFakeAuthHeaderSource(createFakeSessionStore(signedIn ? session : null)),
      ),
    ).toEqual([]);
  });
});
