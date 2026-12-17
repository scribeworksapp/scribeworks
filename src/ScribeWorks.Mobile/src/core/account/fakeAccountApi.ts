import { createHttpAccountApi, type AccountApi } from '../../account/httpAccountApi';
import type { AuthHeaderSource } from '../../auth/AuthHeaderSource';
import type { SessionStore } from '../session/SessionStore';

// The real account client over the global fetch, read at each call, so a spec or the design-parity harness answers it by
// replacing fetch. It never touches a native module.
export function createFakeAccountApi(
  session: SessionStore,
  authHeaders: AuthHeaderSource,
): AccountApi {
  return createHttpAccountApi(session, { fetch: (input, init) => fetch(input, init) }, authHeaders);
}
