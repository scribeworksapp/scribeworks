import { describe, expect, it } from 'vitest';
import type { Session } from '../core/session/SessionStore';
import { createSecureSessionStore, type SyncSecureStore } from './secureSessionStore';

function memorySecure(): SyncSecureStore & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    deleteItemAsync: async (key) => void values.delete(key),
  };
}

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

describe('session', () => {
  it('secure store round-trip', async () => {
    const secure = memorySecure();
    const first = createSecureSessionStore(secure);
    expect(first.get()).toBeNull();
    let notified = 0;
    first.subscribe(() => notified++);

    await first.set(session);

    expect(notified).toBe(1);
    expect(createSecureSessionStore(secure).get()).toEqual(session);

    await first.clear();

    expect(first.get()).toBeNull();
    expect(createSecureSessionStore(secure).get()).toBeNull();
    expect(notified).toBe(2);
  });

  it('a damaged stored value is signed out', () => {
    const secure = memorySecure();
    secure.setItem('scribeworks.session', '{"serverUrl":1}');

    expect(createSecureSessionStore(secure).get()).toBeNull();
  });
});
