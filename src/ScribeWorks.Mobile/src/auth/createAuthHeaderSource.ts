import type { SessionStore } from '../core/session/SessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import type { EntraSignIn } from '../signIn/entra/EntraSignIn';
import type { EntraTokenStore } from '../signIn/entra/EntraTokenStore';
import type { AuthHeaderSource } from './AuthHeaderSource';
import { requestHeaders } from './requestHeaders';

// TODO: read stored Entra tokens, refresh when expired, and build requestHeaders with the live access token.
export function createAuthHeaderSource(
  session: SessionStore,
  tokens: EntraTokenStore,
  entraSignIn: EntraSignIn,
  now: () => number,
): AuthHeaderSource {
  void tokens;
  void entraSignIn;
  void now;
  const forSession = () => {
    const s = session.get();
    if (!s) throw new ApiFailure('unauthorized', undefined, 'Signed out');
    return requestHeaders(s, null);
  };

  return {
    headers: async () => forSession(),
    cachedHeaders: () => forSession(),
  };
}
