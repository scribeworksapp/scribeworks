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

function parseEntra(value: unknown): Session['entra'] | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const entra = value as { tenant?: unknown; clientId?: unknown; scope?: unknown };
  if (
    typeof entra.tenant === 'string' &&
    typeof entra.clientId === 'string' &&
    typeof entra.scope === 'string'
  ) {
    return { tenant: entra.tenant, clientId: entra.clientId, scope: entra.scope };
  }
  return undefined;
}

function parse(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Session> | null;
    if (!value || typeof value.serverUrl !== 'string' || typeof value.secret !== 'string')
      return null;
    if (typeof value.deviceId !== 'string' || !value.me || !value.serverUrl || !value.secret)
      return null;
    const session: Session = {
      serverUrl: value.serverUrl,
      secret: value.secret,
      deviceId: value.deviceId,
      me: value.me as Session['me'],
    };
    const entra = parseEntra(value.entra);
    if (entra) session.entra = entra;
    return session;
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
  // False where the keychain class does not exist (Android): nothing to migrate.
  migrateKeychainClass = true,
): SessionStore {
  let loaded = false;
  let session: Session | null = null;
  const listeners = new Set<() => void>();
  const notify = () => [...listeners].forEach((l) => l());
  // expo-secure-store 58 passes kSecAttrAccessible to SecItemUpdate when keychainAccessible is given, so writing the
  // item again moves it to the new class in place. No delete: a crash between delete and set would lose the session.
  const migrate = () => {
    void (async () => {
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
    if (!session || !migrateKeychainClass) return;
    try {
      if (secure.getItem(MIGRATED_KEY, options) === '1') return;
    } catch {
      // The marker is unreadable: try again on a later launch rather than fail this read.
      return;
    }
    migrate();
  };

  return {
    get() {
      load();
      return session;
    },
    async set(next) {
      secure.setItem(SESSION_KEY, JSON.stringify(next), options);
      // Written with the current class, so a later launch has nothing to migrate.
      if (migrateKeychainClass) secure.setItem(MIGRATED_KEY, '1', options);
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
