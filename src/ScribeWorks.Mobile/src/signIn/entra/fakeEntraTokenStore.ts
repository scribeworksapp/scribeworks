import type { EntraTokenStore } from './EntraTokenStore';

export function createFakeEntraTokenStore(): EntraTokenStore {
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
