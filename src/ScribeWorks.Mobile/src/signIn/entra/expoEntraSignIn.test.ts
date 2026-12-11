import { beforeEach, describe, expect, it, vi } from 'vitest';

const entraConfig = {
  tenant: '11111111-2222-3333-4444-555555555555',
  clientId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  scope: 'https://scribe-example.msappproxy.net/user_impersonation',
};

const {
  promptAsync,
  exchangeCodeAsync,
  refreshAsync,
  lastAuthRequestRef,
  MockAuthRequest,
  MockTokenError,
} = vi.hoisted(() => {
  const promptAsync = vi.fn();
  const exchangeCodeAsync = vi.fn();
  const refreshAsync = vi.fn();
  const lastAuthRequestRef = { current: null as Record<string, unknown> | null };

  class MockAuthRequest {
    codeVerifier = 'pkce-verifier';
    readonly clientId: string;
    readonly scopes?: string[];
    readonly redirectUri: string;
    readonly usePKCE?: boolean;
    readonly codeChallengeMethod: string;

    constructor(
      request: Record<string, unknown> & {
        clientId: string;
        redirectUri: string;
        codeChallengeMethod: string;
      },
    ) {
      lastAuthRequestRef.current = request;
      this.clientId = request.clientId;
      this.scopes = request.scopes as string[] | undefined;
      this.redirectUri = request.redirectUri;
      this.usePKCE = request.usePKCE as boolean | undefined;
      this.codeChallengeMethod = request.codeChallengeMethod;
    }

    promptAsync = promptAsync;
  }

  class MockTokenError extends Error {
    readonly code: string;
    constructor(code: string) {
      super(code);
      this.code = code;
    }
  }

  return {
    promptAsync,
    exchangeCodeAsync,
    refreshAsync,
    lastAuthRequestRef,
    MockAuthRequest,
    MockTokenError,
  };
});

vi.mock('expo-auth-session', () => ({
  AuthRequest: MockAuthRequest,
  CodeChallengeMethod: { S256: 'S256', Plain: 'plain' },
  ResponseType: { Code: 'code' },
  TokenError: MockTokenError,
  exchangeCodeAsync: (...args: unknown[]) => exchangeCodeAsync(...args),
  refreshAsync: (...args: unknown[]) => refreshAsync(...args),
}));

import { ENTRA_SIGN_IN_REDIRECT, createEntraSignIn } from './expoEntraSignIn';

describe('expoEntraSignIn', () => {
  const pinnedNow = 1_700_000_000_000;
  const now = () => pinnedNow;

  beforeEach(() => {
    lastAuthRequestRef.current = null;
    promptAsync.mockReset();
    exchangeCodeAsync.mockReset();
    refreshAsync.mockReset();
  });

  it('signIn builds AuthRequest with client, offline_access scope, redirect URI and PKCE S256', async () => {
    promptAsync.mockResolvedValue({
      type: 'success',
      params: { code: 'entra-code' },
    });
    exchangeCodeAsync.mockResolvedValue({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresIn: 3600,
    });

    await createEntraSignIn(now).signIn(entraConfig);

    expect(promptAsync).toHaveBeenCalledWith({
      authorizationEndpoint: `https://login.microsoftonline.com/${entraConfig.tenant}/oauth2/v2.0/authorize`,
      tokenEndpoint: `https://login.microsoftonline.com/${entraConfig.tenant}/oauth2/v2.0/token`,
    });
    expect(exchangeCodeAsync).toHaveBeenCalledWith(
      {
        clientId: entraConfig.clientId,
        code: 'entra-code',
        redirectUri: ENTRA_SIGN_IN_REDIRECT,
        extraParams: { code_verifier: 'pkce-verifier' },
      },
      expect.any(Object),
    );
    expect(lastAuthRequestRef.current).toEqual({
      clientId: entraConfig.clientId,
      scopes: [entraConfig.scope, 'offline_access'],
      redirectUri: ENTRA_SIGN_IN_REDIRECT,
      responseType: 'code',
      usePKCE: true,
      codeChallengeMethod: 'S256',
    });
  });

  it('signIn computes expiresAt from injected now and expiresIn', async () => {
    promptAsync.mockResolvedValue({
      type: 'success',
      params: { code: 'c' },
    });
    exchangeCodeAsync.mockResolvedValue({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresIn: 90,
    });

    const tokens = await createEntraSignIn(now).signIn(entraConfig);

    expect(tokens.expiresAt).toBe(pinnedNow + 90 * 1000);
    expect(tokens.accessToken).toBe('access');
    expect(tokens.refreshToken).toBe('refresh');
  });

  it('signIn treats a dismissed browser as cancelled', async () => {
    promptAsync.mockResolvedValue({ type: 'dismiss' });

    await expect(createEntraSignIn(now).signIn(entraConfig)).rejects.toMatchObject({
      code: 'cancelled',
    });
  });

  it('signIn treats a browser error as failed', async () => {
    promptAsync.mockResolvedValue({ type: 'error', params: {}, error: null, errorCode: null });

    await expect(createEntraSignIn(now).signIn(entraConfig)).rejects.toMatchObject({
      code: 'failed',
    });
  });

  it('signIn treats exchange failure as failed', async () => {
    promptAsync.mockResolvedValue({
      type: 'success',
      params: { code: 'c' },
    });
    exchangeCodeAsync.mockRejectedValue(new Error('network'));

    await expect(createEntraSignIn(now).signIn(entraConfig)).rejects.toMatchObject({
      code: 'failed',
    });
  });

  it('signIn treats a token response without refresh_token as failed', async () => {
    promptAsync.mockResolvedValue({
      type: 'success',
      params: { code: 'c' },
    });
    exchangeCodeAsync.mockResolvedValue({
      accessToken: 'access',
      expiresIn: 60,
    });

    await expect(createEntraSignIn(now).signIn(entraConfig)).rejects.toMatchObject({
      code: 'failed',
    });
  });

  it('signIn treats a token response without expires_in as failed', async () => {
    promptAsync.mockResolvedValue({
      type: 'success',
      params: { code: 'c' },
    });
    exchangeCodeAsync.mockResolvedValue({
      accessToken: 'access',
      refreshToken: 'refresh',
    });

    await expect(createEntraSignIn(now).signIn(entraConfig)).rejects.toMatchObject({
      code: 'failed',
    });
  });

  it('refresh maps interaction-style OAuth errors', async () => {
    refreshAsync
      .mockRejectedValueOnce(new MockTokenError('invalid_grant'))
      .mockRejectedValueOnce(new MockTokenError('interaction_required'))
      .mockRejectedValueOnce(new MockTokenError('login_required'))
      .mockRejectedValueOnce(new MockTokenError('consent_required'))
      .mockRejectedValueOnce(new MockTokenError('server_error'));

    for (let i = 0; i < 4; i += 1) {
      await expect(createEntraSignIn(now).refresh(entraConfig, 'rt')).rejects.toMatchObject({
        code: 'interaction_required',
      });
    }
    await expect(createEntraSignIn(now).refresh(entraConfig, 'rt')).rejects.toMatchObject({
      code: 'failed',
    });
  });

  it('refresh returns new tokens with expiry from injected now', async () => {
    refreshAsync.mockResolvedValue({
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
      expiresIn: 120,
    });

    const tokens = await createEntraSignIn(now).refresh(entraConfig, 'refresh-1');

    expect(refreshAsync).toHaveBeenCalledWith(
      {
        clientId: entraConfig.clientId,
        refreshToken: 'refresh-1',
        scopes: [entraConfig.scope, 'offline_access'],
      },
      expect.any(Object),
    );
    expect(tokens).toEqual({
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
      expiresAt: pinnedNow + 120 * 1000,
    });
  });

  it('refresh treats a token response without expires_in as failed', async () => {
    refreshAsync.mockResolvedValue({
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
    });

    await expect(createEntraSignIn(now).refresh(entraConfig, 'refresh-1')).rejects.toMatchObject({
      code: 'failed',
    });
  });
});
