import type { SecureOptions, SyncSecureStore } from '../../session/secureSessionStore';
import { ENTRA_REFRESH_KEY, type EntraTokenStore } from './EntraTokenStore';

const MAX_CHUNK_BYTES = 2000;
const COUNT_KEY = `${ENTRA_REFRESH_KEY}.n`;
const chunkKey = (index: number) => `${ENTRA_REFRESH_KEY}.${index}`;

// RFC 6749 refresh tokens are byte strings restricted to printable ASCII.
function assertAsciiRefreshToken(token: string): void {
  if (!/^[\x21-\x7E]+$/.test(token)) {
    throw new Error('Entra refresh tokens must be printable ASCII');
  }
}

function chunkTokenUtf8(token: string): string[] {
  assertAsciiRefreshToken(token);
  const bytes = new TextEncoder().encode(token);
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += MAX_CHUNK_BYTES) {
    const slice = bytes.slice(offset, offset + MAX_CHUNK_BYTES);
    chunks.push(new TextDecoder().decode(slice));
  }
  if (chunks.length === 0) chunks.push('');
  return chunks;
}

function readChunkCount(secure: SyncSecureStore, options: SecureOptions): number {
  const rawCount = secure.getItem(COUNT_KEY, options);
  if (rawCount === null) return 0;
  const count = Number(rawCount);
  if (!Number.isInteger(count) || count < 0) return 0;
  return count;
}

function readRefreshToken(secure: SyncSecureStore, options: SecureOptions): string | null {
  const count = readChunkCount(secure, options);
  if (count < 1) return null;
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const part = secure.getItem(chunkKey(i), options);
    if (part === null) return null;
    parts.push(part);
  }
  return parts.join('');
}

async function deleteIndexedChunks(
  secure: SyncSecureStore,
  options: SecureOptions,
  fromIndex: number,
  knownCount: number,
): Promise<void> {
  const deletes: Promise<void>[] = [];
  for (let i = fromIndex; i < knownCount; i++) {
    deletes.push(secure.deleteItemAsync(chunkKey(i), options));
  }
  await Promise.all(deletes);
}

async function deleteAllRefreshChunks(
  secure: SyncSecureStore,
  options: SecureOptions,
): Promise<void> {
  const counted = readChunkCount(secure, options);
  await deleteIndexedChunks(secure, options, 0, counted);
  let index = counted;
  while (secure.getItem(chunkKey(index), options) !== null) {
    await secure.deleteItemAsync(chunkKey(index), options);
    index += 1;
  }
  await secure.deleteItemAsync(COUNT_KEY, options);
}

async function writeRefreshToken(
  secure: SyncSecureStore,
  options: SecureOptions,
  token: string,
): Promise<void> {
  const chunks = chunkTokenUtf8(token);
  const previousCount = readChunkCount(secure, options);
  await deleteIndexedChunks(secure, options, chunks.length, previousCount);
  for (let i = 0; i < chunks.length; i++) {
    secure.setItem(chunkKey(i), chunks[i], options);
  }
  secure.setItem(COUNT_KEY, String(chunks.length), options);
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
      await deleteAllRefreshChunks(secure, options);
    },
  };
}
