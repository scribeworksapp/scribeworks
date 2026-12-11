import { describe, expect, it, vi } from 'vitest';
import type { Session } from '../core/session/SessionStore';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { EntraSignInError, type EntraSignIn } from '../signIn/entra/EntraSignIn';
import { createFakeEntraTokenStore } from '../signIn/entra/fakeEntraTokenStore';
import { SCRIBEWORKS_KEY_HEADER } from './requestHeaders';
import { authHeaderSourceContract } from './authHeaderSourceContract';
import { createAuthHeaderSource } from './createAuthHeaderSource';

const plainSession: Session = {
  serverUrl: 'https://scribe.example',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'Sam',
    email: 'sam@example.com',
    photoUrl: null,
    state: 'approved',
    isAdmin: false,
  },
};

const entra = {
  tenant: '11111111-2222-3333-4444-555555555555',
  clientId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  scope: 'https://scribe-example.msappproxy.net/user_impersonation',
};

const entraSession: Session = { ...plainSession, entra };

function makeSource(options: {
  session: Session | null;
  now?: () => number;
  entraSignIn?: EntraSignIn;
  tokenBacking?: {
    refreshToken: string | null;
    access: { accessToken: string; expiresAt: number } | null;
  };
}) {
  const session = createFakeSessionStore(options.session);
  const tokenBacking = options.tokenBacking ?? { refreshToken: null, access: null };
  const tokens = createFakeEntraTokenStore(tokenBacking);
  const entraSignIn =
    options.entraSignIn ??
    ({
      signIn: async () => ({
        accessToken: 'unused',
        refreshToken: 'unused',
        expiresAt: 0,
      }),
      refresh: async () => ({
        accessToken: 'refreshed-access',
        refreshToken: 'refreshed-refresh',
        expiresAt: 9_000,
      }),
    } satisfies EntraSignIn);
  const source = createAuthHeaderSource(session, tokens, entraSignIn, options.now ?? (() => 1_000));
  return { session, tokens, source, entraSignIn };
}

describe('authHeaderSourceContract', () => {
  it('createAuthHeaderSource satisfies C-E6 for plain sessions', async () => {
    expect(
      await authHeaderSourceContract((s) => makeSource({ session: s }).source, plainSession),
    ).toEqual([]);
  });
});

describe('AuthHeaders_WhenPlainSession_ShouldMatchToday', () => {
  it('sends only Authorization with the device secret', async () => {
    const { source } = makeSource({ session: plainSession });
    await expect(source.headers()).resolves.toEqual({ Authorization: 'Bearer swd_secret' });
    expect(source.cachedHeaders()).toEqual({ Authorization: 'Bearer swd_secret' });
  });
});

describe('AuthHeaders_WhenEntraTokenFresh_ShouldSendBoth', () => {
  it('sends Entra bearer and X-ScribeWorks-Key when access is still valid', async () => {
    const { source } = makeSource({
      session: entraSession,
      tokenBacking: {
        refreshToken: 'refresh',
        access: { accessToken: 'live-access', expiresAt: 1_000_000 },
      },
      now: () => 1_000,
    });
    const headers = await source.headers();
    expect(headers).toEqual({
      Authorization: 'Bearer live-access',
      [SCRIBEWORKS_KEY_HEADER]: 'swd_secret',
    });
    expect(source.cachedHeaders()).toEqual(headers);
  });
});

describe('AuthHeaders_WhenTokenNearExpiry_ShouldRefreshOnceForConcurrentCalls', () => {
  it('refreshes once when many callers ask at the same time', async () => {
    const refresh = vi.fn(async () => ({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      expiresAt: 50_000,
    }));
    const { source, tokens } = makeSource({
      session: entraSession,
      entraSignIn: { signIn: refresh, refresh },
      tokenBacking: {
        refreshToken: 'old-refresh',
        access: { accessToken: 'stale-access', expiresAt: 1_500 },
      },
      now: () => 1_000,
    });
    const results = await Promise.all([source.headers(), source.headers(), source.headers()]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith(entra, 'old-refresh');
    for (const headers of results) {
      expect(headers).toEqual({
        Authorization: 'Bearer new-access',
        [SCRIBEWORKS_KEY_HEADER]: 'swd_secret',
      });
    }
    expect(tokens.getAccess()).toEqual({ accessToken: 'new-access', expiresAt: 50_000 });
    expect(tokens.getRefreshToken()).toBe('new-refresh');
  });
});

describe('AuthHeaders_WhenRefreshFails_ShouldSendKeyOnly', () => {
  it('keeps the session and returns key-only headers', async () => {
    const { source, session } = makeSource({
      session: entraSession,
      entraSignIn: {
        signIn: async () => {
          throw new EntraSignInError('failed');
        },
        refresh: async () => {
          throw new EntraSignInError('failed');
        },
      },
      tokenBacking: {
        refreshToken: 'old-refresh',
        access: { accessToken: 'stale-access', expiresAt: 1_000 },
      },
      now: () => 2_000,
    });
    const headers = await source.headers();
    expect(headers).toEqual({ [SCRIBEWORKS_KEY_HEADER]: 'swd_secret' });
    expect(session.get()).toEqual(entraSession);
  });
});

describe('createAuthHeaderSource', () => {
  it('throws unauthorized when signed out', async () => {
    const { source } = makeSource({ session: null });
    await expect(source.headers()).rejects.toBeInstanceOf(ApiFailure);
    expect(() => source.cachedHeaders()).toThrow(ApiFailure);
  });

  it('clears token storage when the session is cleared', async () => {
    const tokenBacking = {
      refreshToken: 'refresh' as string | null,
      access: { accessToken: 'access', expiresAt: 9_999 } as {
        accessToken: string;
        expiresAt: number;
      } | null,
    };
    const { session, tokens } = makeSource({ session: entraSession, tokenBacking });
    expect(tokens.getRefreshToken()).toBe('refresh');
    await session.clear();
    expect(tokens.getRefreshToken()).toBeNull();
    expect(tokens.getAccess()).toBeNull();
  });
});
