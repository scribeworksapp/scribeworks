import { createHttpAccountApi, type AccountApi } from '../account/httpAccountApi';
import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import { expoHttpPorts } from '../upload/expoHttpPorts';

export function createAccount(session: SessionStore, authHeaders: AuthHeaderSource): AccountApi {
  return createHttpAccountApi(session, expoHttpPorts, authHeaders);
}
