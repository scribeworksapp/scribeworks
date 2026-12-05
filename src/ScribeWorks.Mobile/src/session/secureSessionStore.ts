import type { Session, SessionStore } from '../core/session/SessionStore';

// expo-secure-store's surface: synchronous get and set, asynchronous delete.
export interface SyncSecureStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  deleteItemAsync(key: string): Promise<void>;
}

export const SESSION_KEY = 'scribeworks.session';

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
export function createSecureSessionStore(secure: SyncSecureStore): SessionStore {
  let loaded = false;
  let session: Session | null = null;
  const listeners = new Set<() => void>();
  const notify = () => [...listeners].forEach((l) => l());
  const load = () => {
    if (!loaded) {
      session = parse(secure.getItem(SESSION_KEY));
      loaded = true;
    }
  };

  return {
    get() {
      load();
      return session;
    },
    async set(next) {
      secure.setItem(SESSION_KEY, JSON.stringify(next));
      session = next;
      loaded = true;
      notify();
    },
    async clear() {
      session = null;
      loaded = true;
      // An empty value is no session, so a launch is signed out even if the delete never lands.
      secure.setItem(SESSION_KEY, '');
      await secure.deleteItemAsync(SESSION_KEY);
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
