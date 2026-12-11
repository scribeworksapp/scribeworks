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
  const store: SyncSecureStore = {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
    async deleteItemAsync(key) {
      values.delete(key);
    },
  };
  return { store, values };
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
  it('splits refresh tokens into 2000-byte SecureStore items', () => {
    const { store, values } = memorySecure();
    const tokenStore = createSecureEntraTokenStore(store, options);
    const token = 'x'.repeat(4501);
    tokenStore.setRefreshToken(token);
    expect(Number(values.get(countKey))).toBe(3);
    expect(values.get(chunkKey(0))).toHaveLength(2000);
    expect(values.get(chunkKey(1))).toHaveLength(2000);
    expect(values.get(chunkKey(2))).toHaveLength(501);
    expect(tokenStore.getRefreshToken()).toBe(token);
    expect(tokenStore.getAccess()).toBeNull();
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
});
