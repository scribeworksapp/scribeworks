import type { EntraConfig, EntraSignIn, EntraTokens } from './EntraSignIn';

export function createFakeEntraSignIn(
  tokens: EntraTokens = {
    accessToken: 'fake-access',
    refreshToken: 'fake-refresh',
    expiresAt: 0,
  },
): EntraSignIn {
  return {
    signIn: async (config: EntraConfig) => {
      void config;
      return tokens;
    },
    refresh: async (config: EntraConfig, refreshToken: string) => {
      void config;
      void refreshToken;
      return tokens;
    },
  };
}
