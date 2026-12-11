import type { EntraSignIn, EntraTokens } from './EntraSignIn';

export function createFakeEntraSignIn(
  tokens: EntraTokens = {
    accessToken: 'fake-access',
    refreshToken: 'fake-refresh',
    expiresAt: 0,
  },
): EntraSignIn {
  return {
    signIn: async () => tokens,
    refresh: async () => tokens,
  };
}
