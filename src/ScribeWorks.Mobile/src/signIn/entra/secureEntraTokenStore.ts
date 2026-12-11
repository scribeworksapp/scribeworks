import type { SecureOptions, SyncSecureStore } from '../../session/secureSessionStore';
import { ENTRA_REFRESH_KEY, type EntraTokenStore } from './EntraTokenStore';

const MAX_CHUNK_BYTES = 2000;
const COUNT_KEY = `${ENTRA_REFRESH_KEY}.n`;
const chunkKey = (index: number) => `${ENTRA_REFRESH_KEY}.${index}`;

function readRefreshToken(secure: SyncSecureStore, options: SecureOptions): string | null {
  const rawCount = secure.getItem(COUNT_KEY, options);
  if (rawCount === null) return null;
  const count = Number(rawCount);
  if (!Number.isInteger(count) || count < 1) return null;
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const part = secure.getItem(chunkKey(i), options);
    if (part === null) return null;
    parts.push(part);
  }
  return parts.join('');
}

function writeRefreshToken(secure: SyncSecureStore, options: SecureOptions, token: string): void {
  const chunks: string[] = [];
  for (let i = 0; i < token.length; i += MAX_CHUNK_BYTES) {
    chunks.push(token.slice(i, i + MAX_CHUNK_BYTES));
  }
  if (chunks.length === 0) chunks.push('');
  const previousRaw = secure.getItem(COUNT_KEY, options);
  const previousCount =
    previousRaw === null ? 0 : Number.isInteger(Number(previousRaw)) ? Number(previousRaw) : 0;
  for (let i = 0; i < chunks.length; i++) {
    secure.setItem(chunkKey(i), chunks[i], options);
  }
  for (let i = chunks.length; i < previousCount; i++) {
    void secure.deleteItemAsync(chunkKey(i), options);
  }
  secure.setItem(COUNT_KEY, String(chunks.length), options);
}

function deleteRefreshChunks(secure: SyncSecureStore, options: SecureOptions): void {
  const rawCount = secure.getItem(COUNT_KEY, options);
  const count = rawCount === null ? 0 : Number.isInteger(Number(rawCount)) ? Number(rawCount) : 0;
  for (let i = 0; i < count; i++) {
    void secure.deleteItemAsync(chunkKey(i), options);
  }
  void secure.deleteItemAsync(COUNT_KEY, options);
}

// C-E4: refresh token in SecureStore (chunked); access token in memory only.
export function createSecureEntraTokenStore(
  secure: SyncSecureStore,
  options: SecureOptions,
): EntraTokenStore {
  let access: { accessToken: string; expiresAt: number } | null = null;
  return {
    getRefreshToken: () => readRefreshToken(secure, options),
    setRefreshToken: (token) => writeRefreshToken(secure, options, token),
    getAccess: () => access,
    setAccess: (value) => {
      access = value;
    },
    clear: async () => {
      access = null;
      deleteRefreshChunks(secure, options);
    },
  };
}
