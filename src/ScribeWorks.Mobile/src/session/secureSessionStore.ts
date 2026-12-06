import type { Session, SessionStore } from '../core/session/SessionStore';

// expo-secure-store's surface: synchronous get and set, asynchronous delete.
export interface SecureOptions {
  keychainAccessible: number;
}

export interface SyncSecureStore {
  getItem(key: string, options?: SecureOptions): string | null;
  setItem(key: string, value: string, options?: SecureOptions): void;
  deleteItemAsync(key: string, options?: SecureOptions): Promise<void>;
}

export const SESSION_KEY = 'scribeworks.session';
// Set once the item has been rewritten with the after-first-unlock class.
export const MIGRATED_KEY = 'scribeworks.session.migrated';

function parse(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Session> | null;
    if (!value || typeof value.serverUrl !== 'string' || typeof value.secret !== 'string')
      return null;
    if (typeof value.deviceId !== 'string' || !value.me || !value.serverUrl || !value.secret)
      return null;
    return value as Session;
  } catch {
    return null;
  }
}

// C6 SessionStore on secure storage. The first get() reads storage (so a launch already knows which side of the gate to
// show); every change writes through, and the same object is returned until something changes.
// Every access passes `options`, so a locked phone can still read the session (iOS keychain class; Android ignores it).
export function createSecureSessionStore(
  secure: SyncSecureStore,
  options: SecureOptions,
): SessionStore {
  let loaded = false;
  let session: Session | null = null;
  const listeners = new Set<() => void>();
  const notify = () => [...listeners].forEach((l) => l());
  // A keychain item keeps its accessibility class when updated, so an existing install is deleted and written again.
  const migrate = () => {
    void (async () => {
      await secure.deleteItemAsync(SESSION_KEY, options);
      // The person may have signed out or in meanwhile: write what is current, not what was read.
      if (session) secure.setItem(SESSION_KEY, JSON.stringify(session), options);
      secure.setItem(MIGRATED_KEY, '1', options);
    })().catch(() => {
      // Left unmarked, so the next launch tries again.
    });
  };
  const load = () => {
    if (loaded) return;
    let raw: string | null;
    try {
      raw = secure.getItem(SESSION_KEY, options);
    } catch {
      // A locked keychain throws: not loaded yet, not signed out. The next get() reads again.
      return;
    }
    session = parse(raw);
    loaded = true;
    if (session && secure.getItem(MIGRATED_KEY, options) !== '1') migrate();
  };

  return {
    get() {
      load();
      return session;
    },
    async set(next) {
      secure.setItem(SESSION_KEY, JSON.stringify(next), options);
      session = next;
      loaded = true;
      notify();
    },
    async clear() {
      session = null;
      loaded = true;
      // An empty value is no session, so a launch is signed out even if the delete never lands.
      secure.setItem(SESSION_KEY, '', options);
      await secure.deleteItemAsync(SESSION_KEY, options);
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
