import {
  AuthRequest,
  CodeChallengeMethod,
  ResponseType,
  TokenError,
  exchangeCodeAsync,
  refreshAsync,
  type DiscoveryDocument,
} from 'expo-auth-session';
import type { EntraConfig } from './EntraSignIn';
import { EntraSignInError, type EntraSignIn, type EntraTokens } from './EntraSignIn';

export const ENTRA_SIGN_IN_REDIRECT = 'scribeworks://entra-signed-in';

function discoveryForTenant(
  tenant: string,
): Pick<DiscoveryDocument, 'authorizationEndpoint' | 'tokenEndpoint'> {
  const base = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0`;
  return {
    authorizationEndpoint: `${base}/authorize`,
    tokenEndpoint: `${base}/token`,
  };
}

function entraScopes(scope: string): string[] {
  return [scope, 'offline_access'];
}

function tokensFromResponse(
  accessToken: string,
  refreshToken: string | undefined,
  issuedAtSec: number,
  expiresInSec: number | undefined,
  now: () => number,
): EntraTokens {
  const issuedAt = issuedAtSec > 0 ? issuedAtSec : Math.floor(now() / 1000);
  const expiresIn = expiresInSec ?? 0;
  return {
    accessToken,
    refreshToken: refreshToken ?? '',
    expiresAt: (issuedAt + expiresIn) * 1000,
  };
}

function mapRefreshError(error: unknown): EntraSignInError {
  if (error instanceof TokenError) {
    const code = error.code;
    if (code === 'invalid_grant' || code === 'interaction_required') {
      return new EntraSignInError('interaction_required');
    }
  }
  return new EntraSignInError('failed');
}

export function createEntraSignIn(now: () => number): EntraSignIn {
  return {
    async signIn(config: EntraConfig): Promise<EntraTokens> {
      const discovery = discoveryForTenant(config.tenant);
      const request = new AuthRequest({
        clientId: config.clientId,
        scopes: entraScopes(config.scope),
        redirectUri: ENTRA_SIGN_IN_REDIRECT,
        responseType: ResponseType.Code,
        usePKCE: true,
        codeChallengeMethod: CodeChallengeMethod.S256,
      });
      await request.getAuthRequestConfigAsync();
      const result = await request.promptAsync(discovery);
      if (result.type === 'cancel' || result.type === 'dismiss') {
        throw new EntraSignInError('cancelled');
      }
      if (result.type !== 'success') {
        throw new EntraSignInError('failed');
      }
      const code = result.params.code;
      if (!code || !request.codeVerifier) {
        throw new EntraSignInError('failed');
      }
      let tokenResponse;
      try {
        tokenResponse = await exchangeCodeAsync(
          {
            clientId: config.clientId,
            code,
            redirectUri: ENTRA_SIGN_IN_REDIRECT,
            extraParams: { code_verifier: request.codeVerifier },
          },
          discovery,
        );
      } catch {
        throw new EntraSignInError('failed');
      }
      if (!tokenResponse.refreshToken) {
        throw new EntraSignInError('failed');
      }
      return tokensFromResponse(
        tokenResponse.accessToken,
        tokenResponse.refreshToken,
        tokenResponse.issuedAt,
        tokenResponse.expiresIn,
        now,
      );
    },

    async refresh(config: EntraConfig, refreshToken: string): Promise<EntraTokens> {
      const discovery = discoveryForTenant(config.tenant);
      try {
        const tokenResponse = await refreshAsync(
          {
            clientId: config.clientId,
            refreshToken,
            scopes: entraScopes(config.scope),
          },
          discovery,
        );
        if (!tokenResponse.accessToken) {
          throw new EntraSignInError('failed');
        }
        return tokensFromResponse(
          tokenResponse.accessToken,
          tokenResponse.refreshToken ?? refreshToken,
          tokenResponse.issuedAt,
          tokenResponse.expiresIn,
          now,
        );
      } catch (error) {
        if (error instanceof EntraSignInError) throw error;
        throw mapRefreshError(error);
      }
    },
  };
}
