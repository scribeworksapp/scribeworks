import type { SecureOptions, SyncSecureStore } from '../../session/secureSessionStore';
import type { EntraTokenStore } from './EntraTokenStore';

// TODO: persist the refresh token under ENTRA_REFRESH_KEY with chunking for long values; keep access in memory only.
export function createSecureEntraTokenStore(
  secure: SyncSecureStore,
  options: SecureOptions,
): EntraTokenStore {
  void secure;
  void options;
  let refreshToken: string | null = null;
  let access: { accessToken: string; expiresAt: number } | null = null;
  return {
    getRefreshToken: () => refreshToken,
    setRefreshToken: (token) => {
      refreshToken = token;
    },
    getAccess: () => access,
    setAccess: (value) => {
      access = value;
    },
    clear: async () => {
      refreshToken = null;
      access = null;
    },
  };
}
