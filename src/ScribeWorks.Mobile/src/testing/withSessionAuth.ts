import { createFakeAuthHeaderSource } from '../auth/fakeAuthHeaderSource';
import { createFakeAccountApi } from '../core/account/fakeAccountApi';
import type { SessionStore } from '../core/session/SessionStore';

export function withSessionAuth<T extends object>(session: SessionStore, overrides: T) {
  const authHeaders = createFakeAuthHeaderSource(session);
  return {
    session,
    authHeaders,
    account: createFakeAccountApi(session, authHeaders),
    ...overrides,
  };
}
