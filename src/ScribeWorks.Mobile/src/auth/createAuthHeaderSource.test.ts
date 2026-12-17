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
  scope: 'https://scribe.example.com/user_impersonation',
};

const entraSession: Session = { ...plainSession, entra };

function makeSource(options: {
  session: Session | null;
  now?: () => number;
  version?: string;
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
  const source = createAuthHeaderSource(
    session,
    tokens,
    entraSignIn,
    options.now ?? (() => 1_000),
    options.version,
  );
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

describe('AuthHeaders_WhenMissingAccess_ShouldRefresh', () => {
  it('refreshes when the access token is absent but a refresh token exists', async () => {
    const refresh = vi.fn(async () => ({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      expiresAt: 50_000,
    }));
    const { source } = makeSource({
      session: entraSession,
      entraSignIn: { signIn: refresh, refresh },
      tokenBacking: { refreshToken: 'old-refresh', access: null },
      now: () => 1_000,
    });
    const headers = await source.headers();
    expect(refresh).toHaveBeenCalledOnce();
    expect(headers.Authorization).toBe('Bearer new-access');
  });
});

describe('AuthHeaders_WhenRefreshFails_ShouldThrowUnauthorized', () => {
  it('throws unauthorized when the access token is expired and refresh fails', async () => {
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
    await expect(source.headers()).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(session.get()).toEqual(entraSession);
  });

  it('keeps an unexpired cached access token when refresh fails inside the buffer', async () => {
    const { source } = makeSource({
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
        access: { accessToken: 'still-good', expiresAt: 1_500 },
      },
      now: () => 1_000,
    });
    const headers = await source.headers();
    expect(headers).toEqual({
      Authorization: 'Bearer still-good',
      [SCRIBEWORKS_KEY_HEADER]: 'swd_secret',
    });
  });
});

describe('createAuthHeaderSource', () => {
  it('throws unauthorized when signed out', async () => {
    const { source } = makeSource({ session: null });
    await expect(source.headers()).rejects.toBeInstanceOf(ApiFailure);
    expect(() => source.cachedHeaders()).toThrow(ApiFailure);
  });

  it('cachedHeaders throws when Entra access is missing', () => {
    const { source } = makeSource({
      session: entraSession,
      tokenBacking: { refreshToken: 'r', access: null },
    });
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

  it('does not persist refresh results after sign-out during an in-flight refresh', async () => {
    let resolveRefresh!: (value: {
      accessToken: string;
      refreshToken: string;
      expiresAt: number;
    }) => void;
    const refresh = vi.fn(
      () =>
        new Promise<{
          accessToken: string;
          refreshToken: string;
          expiresAt: number;
        }>((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    const { session, tokens, source } = makeSource({
      session: entraSession,
      entraSignIn: { signIn: refresh, refresh },
      tokenBacking: {
        refreshToken: 'old-refresh',
        access: { accessToken: 'stale', expiresAt: 500 },
      },
      now: () => 1_000,
    });
    const pending = source.headers();
    await session.clear();
    resolveRefresh({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      expiresAt: 9_000,
    });
    await expect(pending).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(tokens.getRefreshToken()).toBeNull();
    expect(tokens.getAccess()).toBeNull();
  });

  it('rethrows non-EntraSignInError failures from refresh', async () => {
    const { source } = makeSource({
      session: entraSession,
      entraSignIn: {
        signIn: async () => {
          throw new Error('storage blew up');
        },
        refresh: async () => {
          throw new Error('storage blew up');
        },
      },
      tokenBacking: {
        refreshToken: 'old-refresh',
        access: { accessToken: 'stale', expiresAt: 500 },
      },
      now: () => 1_000,
    });
    await expect(source.headers()).rejects.toThrow('storage blew up');
  });
});

describe('AppVersion_WhenKnown_ShouldRideOnEveryCall', () => {
  it('headers carry the version for a plain session', async () => {
    const { source } = makeSource({ session: plainSession, version: '0.0.52' });
    await expect(source.headers()).resolves.toEqual({
      Authorization: 'Bearer swd_secret',
      'X-App-Version': '0.0.52',
    });
  });

  it('headers carry the version for an Entra session', async () => {
    const { source } = makeSource({
      session: entraSession,
      version: '0.0.52',
      tokenBacking: {
        refreshToken: 'refresh',
        access: { accessToken: 'live-access', expiresAt: 1_000_000 },
      },
    });
    await expect(source.headers()).resolves.toEqual({
      Authorization: 'Bearer live-access',
      [SCRIBEWORKS_KEY_HEADER]: 'swd_secret',
      'X-App-Version': '0.0.52',
    });
  });

  it('cachedHeaders carry the version', () => {
    const { source } = makeSource({ session: plainSession, version: '0.0.52' });
    expect(source.cachedHeaders()).toEqual({
      Authorization: 'Bearer swd_secret',
      'X-App-Version': '0.0.52',
    });
  });

  it('an unknown version sends no header', async () => {
    for (const version of [undefined, 'unknown', '']) {
      const { source } = makeSource({ session: plainSession, version });
      await expect(source.headers()).resolves.toEqual({ Authorization: 'Bearer swd_secret' });
      expect(source.cachedHeaders()).toEqual({ Authorization: 'Bearer swd_secret' });
    }
  });
});
