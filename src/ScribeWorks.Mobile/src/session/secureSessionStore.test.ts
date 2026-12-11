import { describe, expect, it, vi } from 'vitest';
import type { Session } from '../core/session/SessionStore';
import {
  createSecureSessionStore,
  MIGRATED_KEY,
  SESSION_KEY,
  type SecureOptions,
  type SyncSecureStore,
} from './secureSessionStore';

const options: SecureOptions = { keychainAccessible: 1 };
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function memorySecure() {
  const values = new Map<string, string>();
  const calls: string[] = [];
  const store: SyncSecureStore & {
    values: Map<string, string>;
    calls: string[];
    optionsSeen: unknown[];
    failReads: boolean;
  } = {
    values,
    calls,
    optionsSeen: [],
    failReads: false,
    getItem(key, o) {
      store.optionsSeen.push(o);
      if (store.failReads) throw new Error('locked');
      return values.get(key) ?? null;
    },
    setItem(key, value, o) {
      store.optionsSeen.push(o);
      calls.push(`set ${key}`);
      values.set(key, value);
    },
    async deleteItemAsync(key, o) {
      store.optionsSeen.push(o);
      calls.push(`delete ${key}`);
      values.delete(key);
    },
  };
  return store;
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
  it('drops a malformed entra block when reading storage', async () => {
    const secure = memorySecure();
    secure.setItem(
      SESSION_KEY,
      JSON.stringify({
        ...session,
        entra: { tenant: 't-only', clientId: 'c' },
      }),
    );
    expect(createSecureSessionStore(secure, options).get()).toEqual(session);
  });

  it('secure store round-trips entra settings and still reads a session without them', async () => {
    const secure = memorySecure();
    const store = createSecureSessionStore(secure, options);
    const withEntra: Session = {
      ...session,
      entra: {
        tenant: '75f66454-79b5-4efd-8233-0349b412607c',
        clientId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        scope: 'https://scribe-example.msappproxy.net/user_impersonation',
      },
    };
    await store.set(withEntra);
    expect(createSecureSessionStore(secure, options).get()).toEqual(withEntra);
    await store.set(session);
    expect(createSecureSessionStore(secure, options).get()).toEqual(session);
  });

  it('secure store round-trip', async () => {
    const secure = memorySecure();
    const first = createSecureSessionStore(secure, options);
    expect(first.get()).toBeNull();
    let notified = 0;
    first.subscribe(() => notified++);

    await first.set(session);

    expect(notified).toBe(1);
    expect(createSecureSessionStore(secure, options).get()).toEqual(session);
    await flush();

    await first.clear();

    expect(first.get()).toBeNull();
    expect(createSecureSessionStore(secure, options).get()).toBeNull();
    expect(notified).toBe(2);
  });

  it('a damaged stored value is signed out', () => {
    const secure = memorySecure();
    secure.setItem(SESSION_KEY, '{"serverUrl":1}');

    expect(createSecureSessionStore(secure, options).get()).toBeNull();
  });

  it('secureSession_WritesAfterFirstUnlock', async () => {
    const secure = memorySecure();
    const store = createSecureSessionStore(secure, options);
    await store.set(session);
    createSecureSessionStore(secure, options).get();

    expect(secure.optionsSeen.length).toBeGreaterThan(1);
    expect(secure.optionsSeen.every((o) => o === options)).toBe(true);
  });

  it('secureSession_MigratesOnceBySettingAgain', async () => {
    const secure = memorySecure();
    secure.values.set(SESSION_KEY, JSON.stringify(session));
    const store = createSecureSessionStore(secure, options);

    expect(store.get()).toEqual(session);
    await flush();

    expect(secure.calls).toEqual([`set ${SESSION_KEY}`, `set ${MIGRATED_KEY}`]);
    expect(JSON.parse(secure.values.get(SESSION_KEY) as string)).toEqual(session);

    secure.calls.length = 0;
    expect(createSecureSessionStore(secure, options).get()).toEqual(session);
    await flush();
    expect(secure.calls).toEqual([]);
  });

  it('secureSession_MigrationKeepsASignOutThatLandsFirst', async () => {
    const secure = memorySecure();
    secure.values.set(SESSION_KEY, JSON.stringify(session));
    const store = createSecureSessionStore(secure, options);
    store.get();
    await store.clear();
    await flush();

    expect(secure.values.has(SESSION_KEY)).toBe(false);
  });

  it('secureSession_ClearPassesOptions', async () => {
    const secure = memorySecure();
    const spy = vi.spyOn(secure, 'deleteItemAsync');
    const store = createSecureSessionStore(secure, options);
    await store.set(session);
    await store.clear();

    expect(spy).toHaveBeenCalledWith(SESSION_KEY, options);
  });

  it('secureSession_LockedReadIsNotSignedOut', async () => {
    const secure = memorySecure();
    secure.values.set(SESSION_KEY, JSON.stringify(session));
    secure.failReads = true;
    const store = createSecureSessionStore(secure, options);

    expect(store.get()).toBeNull();
    secure.failReads = false;
    expect(store.get()).toEqual(session);
  });

  it('secureSession_SetWritesTheMigratedMarker', async () => {
    const secure = memorySecure();
    await createSecureSessionStore(secure, options).set(session);
    secure.calls.length = 0;

    expect(createSecureSessionStore(secure, options).get()).toEqual(session);
    await flush();

    expect(secure.values.get(MIGRATED_KEY)).toBe('1');
    expect(secure.calls).toEqual([]);
  });

  it('secureSession_UnreadableMarkerDoesNotThrowFromGet', async () => {
    const secure = memorySecure();
    secure.values.set(SESSION_KEY, JSON.stringify(session));
    const realGet = secure.getItem.bind(secure);
    secure.getItem = (key, o) => {
      if (key === MIGRATED_KEY) throw new Error('locked');
      return realGet(key, o);
    };
    const store = createSecureSessionStore(secure, options);

    expect(() => store.get()).not.toThrow();
    expect(store.get()).toEqual(session);
    await flush();
    expect(secure.calls).toEqual([]);
  });

  it('secureSession_NoMigrationWhenDisabled', async () => {
    const secure = memorySecure();
    secure.values.set(SESSION_KEY, JSON.stringify(session));
    const store = createSecureSessionStore(secure, options, false);

    expect(store.get()).toEqual(session);
    await store.set(session);
    await flush();

    expect(secure.calls).toEqual([`set ${SESSION_KEY}`]);
  });
});
