import { createFakeAuthHeaderSource } from '../auth/fakeAuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';

export function withSessionAuth<T extends object>(session: SessionStore, overrides: T) {
  return {
    session,
    authHeaders: createFakeAuthHeaderSource(session),
    ...overrides,
  };
}
