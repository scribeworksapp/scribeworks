import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { AdminSetupApi } from '../core/admin/AdminSetupApi';
import { createHttpAdminSetupApi } from '../core/admin/httpAdminSetupApi';
import type { SessionStore } from '../core/session/SessionStore';
import { expoHttpPorts } from '../upload/expoHttpPorts';

export function createAdminSetup(
  session: SessionStore,
  authHeaders: AuthHeaderSource,
): AdminSetupApi {
  return createHttpAdminSetupApi(session, expoHttpPorts, authHeaders);
}
