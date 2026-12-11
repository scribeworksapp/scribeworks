import type { SessionStore } from '../core/session/SessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import type { EntraSignIn } from '../signIn/entra/EntraSignIn';
import type { EntraTokenStore } from '../signIn/entra/EntraTokenStore';
import type { AuthHeaderSource } from './AuthHeaderSource';
import { requestHeaders } from './requestHeaders';

const REFRESH_BUFFER_MS = 5 * 60 * 1000;

function signedOut(): never {
  throw new ApiFailure('unauthorized', undefined, 'Signed out');
}

function headersForSession(
  session: NonNullable<ReturnType<SessionStore['get']>>,
  tokens: EntraTokenStore,
): Record<string, string> {
  if (!session.entra) return requestHeaders(session, null);
  const access = tokens.getAccess()?.accessToken ?? null;
  return requestHeaders(session, access);
}

// C-E6: one header source for every ScribeWorks HTTP call, refreshing Entra access when needed.
export function createAuthHeaderSource(
  session: SessionStore,
  tokens: EntraTokenStore,
  entraSignIn: EntraSignIn,
  now: () => number,
): AuthHeaderSource {
  let refreshInFlight: Promise<void> | null = null;

  session.subscribe(() => {
    if (!session.get()) void tokens.clear();
  });

  const refreshIfNeeded = async (): Promise<void> => {
    const s = session.get();
    if (!s?.entra) return;
    const current = tokens.getAccess();
    if (current && current.expiresAt > now() + REFRESH_BUFFER_MS) return;
    const refreshToken = tokens.getRefreshToken();
    if (!refreshToken) return;

    if (!refreshInFlight) {
      refreshInFlight = entraSignIn
        .refresh(s.entra, refreshToken)
        .then((next) => {
          tokens.setRefreshToken(next.refreshToken);
          tokens.setAccess({ accessToken: next.accessToken, expiresAt: next.expiresAt });
        })
        .catch(() => {
          tokens.setAccess(null);
        })
        .finally(() => {
          refreshInFlight = null;
        });
    }
    await refreshInFlight;
  };

  return {
    async headers() {
      const s = session.get();
      if (!s) signedOut();
      if (s.entra) await refreshIfNeeded();
      return headersForSession(s, tokens);
    },
    cachedHeaders() {
      const s = session.get();
      if (!s) signedOut();
      return headersForSession(s, tokens);
    },
  };
}
