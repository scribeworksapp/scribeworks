import type { EntraTokenStore } from './EntraTokenStore';

export interface FakeEntraTokenStoreBacking {
  refreshToken: string | null;
  access: { accessToken: string; expiresAt: number } | null;
}

export function createFakeEntraTokenStore(
  backing: FakeEntraTokenStoreBacking = { refreshToken: null, access: null },
): EntraTokenStore {
  return {
    getRefreshToken: () => backing.refreshToken,
    setRefreshToken: (token) => {
      backing.refreshToken = token;
    },
    getAccess: () => backing.access,
    setAccess: (value) => {
      backing.access = value;
    },
    clear: async () => {
      backing.refreshToken = null;
      backing.access = null;
    },
  };
}
