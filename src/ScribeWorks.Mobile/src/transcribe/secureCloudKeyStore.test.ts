import { describe, expect, it } from 'vitest';
import type { SecureOptions, SyncSecureStore } from '../session/secureSessionStore';
import { CLOUD_KEY, createSecureCloudKeyStore } from './secureCloudKeyStore';

const AFTER_FIRST_UNLOCK = 7;
const options: SecureOptions = { keychainAccessible: AFTER_FIRST_UNLOCK };

function fixture() {
  const items = new Map<string, string>();
  const seen: (SecureOptions | undefined)[] = [];
  let locked = false;
  const secure: SyncSecureStore = {
    getItem(key, o) {
      seen.push(o);
      if (locked) throw new Error('locked');
      return items.get(key) ?? null;
    },
    setItem(key, value, o) {
      seen.push(o);
      items.set(key, value);
    },
    async deleteItemAsync(key, o) {
      seen.push(o);
      items.delete(key);
    },
  };
  return {
    store: createSecureCloudKeyStore(secure, options),
    items,
    seen,
    lock: () => (locked = true),
  };
}

describe('secure cloud key store', () => {
  it('has no key until one is saved', async () => {
    expect(await fixture().store.load()).toBeNull();
  });

  it('saves the key under one name and loads it back', async () => {
    const { store, items } = fixture();
    await store.save('sk-or-v1-abc');
    expect(items.get(CLOUD_KEY)).toBe('sk-or-v1-abc');
    expect(await store.load()).toBe('sk-or-v1-abc');
  });

  it('clears the key', async () => {
    const { store } = fixture();
    await store.save('sk-or-v1-abc');
    await store.clear();
    expect(await store.load()).toBeNull();
  });

  it('passes the keychain class on every access, so a locked phone can still read it', async () => {
    const { store, seen } = fixture();
    await store.save('k');
    await store.load();
    await store.clear();
    expect(seen).toHaveLength(3);
    expect(seen.every((o) => o === options)).toBe(true);
  });

  it('throws on a locked keychain instead of saying there is no key', async () => {
    const { store, lock } = fixture();
    await store.save('k');
    lock();
    await expect(store.load()).rejects.toThrow('locked');
  });
});
