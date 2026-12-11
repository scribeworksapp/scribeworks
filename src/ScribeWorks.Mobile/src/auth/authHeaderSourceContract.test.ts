import { describe, expect, it } from 'vitest';
import type { Session } from '../core/session/SessionStore';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createFakeAuthHeaderSource } from './fakeAuthHeaderSource';
import { authHeaderSourceContract } from './authHeaderSourceContract';

const session: Session = {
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
};

describe('authHeaderSourceContract', () => {
  it('fakeAuthHeaderSource satisfies C-E6', async () => {
    expect(
      await authHeaderSourceContract(
        (s) => createFakeAuthHeaderSource(createFakeSessionStore(s)),
        session,
      ),
    ).toEqual([]);
  });
});
