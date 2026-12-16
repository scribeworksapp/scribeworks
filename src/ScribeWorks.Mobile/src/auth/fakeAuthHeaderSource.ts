import type { SessionStore } from '../core/session/SessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import type { AuthHeaderSource } from './AuthHeaderSource';
import { appVersionHeader } from './appVersionHeader';
import { requestHeaders } from './requestHeaders';

// Test double: today's header shape from the session alone (no Entra token refresh).
export function createFakeAuthHeaderSource(
  session: SessionStore,
  version?: string,
): AuthHeaderSource {
  const forSession = () => {
    const s = session.get();
    if (!s) throw new ApiFailure('unauthorized', undefined, 'Signed out');
    return { ...requestHeaders(s, null), ...appVersionHeader(version) };
  };
  return {
    headers: async () => forSession(),
    cachedHeaders: () => forSession(),
  };
}
