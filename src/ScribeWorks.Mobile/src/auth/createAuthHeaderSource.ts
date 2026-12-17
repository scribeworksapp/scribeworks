import type { SessionStore } from '../core/session/SessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { EntraSignInError, type EntraSignIn } from '../signIn/entra/EntraSignIn';
import type { EntraTokenStore } from '../signIn/entra/EntraTokenStore';
import type { AuthHeaderSource } from './AuthHeaderSource';
import { appVersionHeader } from './appVersionHeader';
import { requestHeaders } from './requestHeaders';

const REFRESH_BUFFER_MS = 5 * 60 * 1000;

function signedOut(): never {
  throw new ApiFailure('unauthorized', undefined, 'Signed out');
}

function unexpiredAccess(
  tokens: EntraTokenStore,
  now: () => number,
): { accessToken: string; expiresAt: number } | null {
  const access = tokens.getAccess();
  if (!access || access.expiresAt <= now()) return null;
  return access;
}

function entraBearer(tokens: EntraTokenStore, now: () => number): string {
  const access = unexpiredAccess(tokens, now);
  if (!access) signedOut();
  return access.accessToken;
}

// C-E6: one header source for every ScribeWorks HTTP call, refreshing Entra access when needed.
export function createAuthHeaderSource(
  session: SessionStore,
  tokens: EntraTokenStore,
  entraSignIn: EntraSignIn,
  now: () => number,
  version?: string,
): AuthHeaderSource {
  const versionHeader = appVersionHeader(version);
  let refreshInFlight: Promise<void> | null = null;

  session.subscribe(() => {
    if (!session.get()) void tokens.clear();
  });

  const refreshIfNeeded = async (): Promise<void> => {
    const s = session.get();
    if (!s?.entra) return;

    const current = unexpiredAccess(tokens, now);
    if (current && current.expiresAt > now() + REFRESH_BUFFER_MS) return;

    const refreshToken = tokens.getRefreshToken();
    if (!refreshToken) {
      if (current) return;
      signedOut();
    }

    if (!refreshInFlight) {
      const deviceSecret = s.secret;
      const entra = s.entra;
      refreshInFlight = (async () => {
        try {
          const next = await entraSignIn.refresh(entra, refreshToken);
          const still = session.get();
          if (!still || still.secret !== deviceSecret) return;
          tokens.setRefreshToken(next.refreshToken);
          tokens.setAccess({
            accessToken: next.accessToken,
            expiresAt: next.expiresAt,
          });
        } catch (error) {
          if (!(error instanceof EntraSignInError)) throw error;
          if (unexpiredAccess(tokens, now)) return;
          signedOut();
        } finally {
          refreshInFlight = null;
        }
      })();
    }
    await refreshInFlight;
  };

  return {
    async headers() {
      const s = session.get();
      if (!s) signedOut();
      if (s.entra) await refreshIfNeeded();
      if (!s.entra) return { ...requestHeaders(s, null), ...versionHeader };
      return { ...requestHeaders(s, entraBearer(tokens, now)), ...versionHeader };
    },
    cachedHeaders() {
      const s = session.get();
      if (!s) signedOut();
      if (!s.entra) return { ...requestHeaders(s, null), ...versionHeader };
      return { ...requestHeaders(s, entraBearer(tokens, now)), ...versionHeader };
    },
  };
}
