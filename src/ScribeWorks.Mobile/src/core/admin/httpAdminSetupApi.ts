import type { AuthHeaderSource } from '../../auth/AuthHeaderSource';
import { appUrl } from '../../upload/appUrl';
import { failureFor, type HttpPorts } from '../../upload/httpRecordingsApi';
import type { SessionStore } from '../session/SessionStore';
import { ApiFailure } from '../upload/RecordingsApi';
import {
  AdminSetupError,
  type AdminSetupApi,
  type AdminSetupView,
  type SignUpSettings,
} from './AdminSetupApi';
import { readAdminSetup, readSignUp } from './readAdmin';

function adminError(status: number, body: string): AdminSetupError | null {
  if (status !== 400 && status !== 409) return null;
  try {
    const parsed = JSON.parse(body) as { error?: unknown; field?: unknown };
    if (typeof parsed.error !== 'string') return null;
    return new AdminSetupError(
      status,
      parsed.error,
      typeof parsed.field === 'string' ? parsed.field : null,
    );
  } catch {
    return null;
  }
}

export function createHttpAdminSetupApi(
  session: SessionStore,
  ports: Pick<HttpPorts, 'fetch'>,
  authHeaders: AuthHeaderSource,
): AdminSetupApi {
  async function call<T>(
    method: 'GET' | 'PUT' | 'POST',
    path: string,
    payload?: unknown,
  ): Promise<T> {
    const s = session.get();
    if (!s) throw new ApiFailure('unauthorized', undefined, 'Signed out');
    const auth = await authHeaders.headers();
    let response: Response;
    try {
      response = await ports.fetch(appUrl(s.serverUrl, path), {
        method,
        headers: payload === undefined ? auth : { ...auth, 'Content-Type': 'application/json' },
        body: payload === undefined ? undefined : JSON.stringify(payload),
      });
    } catch {
      throw new ApiFailure('offline', undefined, 'No connection to the server');
    }
    const body = await response.text();
    if (!response.ok) throw adminError(response.status, body) ?? failureFor(response.status, body);
    return JSON.parse(body) as T;
  }

  return {
    setup: async () => readAdminSetup(await call<AdminSetupView>('GET', '/api/admin/setup')),
    signUp: async () => readSignUp(await call<SignUpSettings>('GET', '/api/admin/sign-up')),
    setSignUp: async (request) =>
      readSignUp(await call<SignUpSettings>('PUT', '/api/admin/sign-up', request)),
    quickAiSetup: (request) => call('POST', '/api/settings/ai/quick-setup', request),
  };
}
