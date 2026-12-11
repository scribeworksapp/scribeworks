import { describe, expect, it } from 'vitest';
import type { SecureOptions, SyncSecureStore } from '../../session/secureSessionStore';
import { ENTRA_REFRESH_KEY } from './EntraTokenStore';
import { entraTokenStoreContract } from './entraTokenStoreContract';
import { createSecureEntraTokenStore } from './secureEntraTokenStore';

const options: SecureOptions = { keychainAccessible: 1 };
const countKey = `${ENTRA_REFRESH_KEY}.n`;
const chunkKey = (index: number) => `${ENTRA_REFRESH_KEY}.${index}`;

function memorySecure() {
  const values = new Map<string, string>();
  const pendingDeletes = new Map<string, Promise<void>>();
  const store: SyncSecureStore = {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
    async deleteItemAsync(key) {
      const pending = (async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        values.delete(key);
      })();
      pendingDeletes.set(key, pending);
      await pending;
      pendingDeletes.delete(key);
    },
  };
  return { store, values, pendingDeletes };
}

describe('entraTokenStoreContract', () => {
  it('secureEntraTokenStore satisfies C-E4 storage behaviour', async () => {
    expect(
      await entraTokenStoreContract(
        (backing) => createSecureEntraTokenStore(backing, options),
        () => memorySecure().store,
      ),
    ).toEqual([]);
  });
});

describe('TokenStore_WhenTokenOver2000Bytes_ShouldChunkAndReadBack', () => {
  it('splits refresh tokens into 2000-character chunks', () => {
    const { store, values } = memorySecure();
    const tokenStore = createSecureEntraTokenStore(store, options);
    const token = 'x'.repeat(4501);
    tokenStore.setRefreshToken(token);
    expect(Number(values.get(countKey))).toBe(3);
    expect(values.get(chunkKey(0))!.length).toBe(2000);
    expect(values.get(chunkKey(1))!.length).toBe(2000);
    expect(values.get(chunkKey(2))!.length).toBe(501);
    expect(tokenStore.getRefreshToken()).toBe(token);
    tokenStore.setAccess({ accessToken: 'access', expiresAt: 42 });
    expect(tokenStore.getAccess()).not.toBeNull();
    for (const key of values.keys()) {
      expect(key.startsWith(ENTRA_REFRESH_KEY)).toBe(true);
    }
  });
});

describe('TokenStore_WhenTokenContainsSpace_ShouldRoundTrip', () => {
  it('accepts VSCHAR space in refresh tokens', () => {
    const { store } = memorySecure();
    const tokenStore = createSecureEntraTokenStore(store, options);
    const token = 'refresh with space';
    tokenStore.setRefreshToken(token);
    expect(tokenStore.getRefreshToken()).toBe(token);
  });
});

describe('TokenStore_WhenChunkMissing_ShouldReadNull', () => {
  it('treats a partial chunk set as no refresh token', () => {
    const { store, values } = memorySecure();
    values.set(countKey, '2');
    values.set(chunkKey(0), 'part-a');
    const tokenStore = createSecureEntraTokenStore(store, options);
    expect(tokenStore.getRefreshToken()).toBeNull();
  });
});

describe('TokenStore_WhenShorterTokenReplacesLonger_ShouldReadByCountOnlyUntilClear', () => {
  it('reads the shorter token while clear removes leftover chunks', async () => {
    const { store, values } = memorySecure();
    const tokenStore = createSecureEntraTokenStore(store, options);
    tokenStore.setRefreshToken('y'.repeat(2500));
    expect(values.has(chunkKey(1))).toBe(true);
    tokenStore.setRefreshToken('short');
    expect(Number(values.get(countKey))).toBe(1);
    expect(tokenStore.getRefreshToken()).toBe('short');
  });
});

describe('TokenStore_Access_ShouldStayInMemoryOnly', () => {
  it('never writes the access token into SecureStore', () => {
    const { store, values } = memorySecure();
    const tokenStore = createSecureEntraTokenStore(store, options);
    tokenStore.setAccess({ accessToken: 'entra-access-only-memory', expiresAt: 42 });
    expect(tokenStore.getAccess()?.accessToken).toBe('entra-access-only-memory');
    for (const key of values.keys()) {
      expect(key.startsWith(ENTRA_REFRESH_KEY)).toBe(true);
    }
    expect(values.size).toBe(0);
  });
});

describe('TokenStore_Clear_ShouldDeleteEveryChunk', () => {
  it('removes access and every refresh chunk', async () => {
    const { store, values } = memorySecure();
    const tokenStore = createSecureEntraTokenStore(store, options);
    tokenStore.setRefreshToken('y'.repeat(2500));
    tokenStore.setAccess({ accessToken: 'access', expiresAt: 42 });
    await tokenStore.clear();
    expect(tokenStore.getRefreshToken()).toBeNull();
    expect(tokenStore.getAccess()).toBeNull();
    expect(values.has(countKey)).toBe(false);
    expect(values.has(chunkKey(0))).toBe(false);
    expect(values.has(chunkKey(1))).toBe(false);
  });

  it('awaits chunk deletes during clear before a later write sticks', async () => {
    const { store, values, pendingDeletes } = memorySecure();
    const tokenStore = createSecureEntraTokenStore(store, options);
    tokenStore.setRefreshToken('first-long-' + 'z'.repeat(2500));
    await tokenStore.clear();
    expect(pendingDeletes.size).toBe(0);
    tokenStore.setRefreshToken('second');
    expect(tokenStore.getRefreshToken()).toBe('second');
    expect(values.has(chunkKey(1))).toBe(false);
  });

  it('deletes leftover chunks beyond the count from an earlier long token', async () => {
    const { store, values } = memorySecure();
    const tokenStore = createSecureEntraTokenStore(store, options);
    tokenStore.setRefreshToken('y'.repeat(2500));
    tokenStore.setRefreshToken('short');
    expect(values.has(chunkKey(1))).toBe(true);
    await tokenStore.clear();
    expect(values.has(chunkKey(1))).toBe(false);
  });
});
