import type { AuthHeaderSource } from '../../auth/AuthHeaderSource';
import type { SessionStore } from '../session/SessionStore';
import { ApiFailure } from '../upload/RecordingsApi';
import { appUrl } from '../../upload/appUrl';
import { failureFor, type HttpPorts } from '../../upload/httpRecordingsApi';
import { readAiSettings, readRecordingAi } from './readAi';
import type { AiApi, AiSettingsView, RecordingAiView } from './AiApi';

// Failures are ApiFailure as in httpRecordingsApi; a 404 on a recording's AI card is null, not a failure.
export function createHttpAiApi(
  session: SessionStore,
  ports: HttpPorts,
  authHeaders: AuthHeaderSource,
): AiApi {
  async function get(path: string): Promise<{ status: number; body: string }> {
    const s = session.get();
    if (!s) throw new ApiFailure('unauthorized', undefined, 'Signed out');
    const auth = await authHeaders.headers();
    let response: Response;
    try {
      response = await ports.fetch(appUrl(s.serverUrl.replace(/\/+$/, ''), path), {
        headers: auth,
      });
    } catch {
      throw new ApiFailure('offline', undefined, 'No connection to the server');
    }
    return { status: response.status, body: await response.text() };
  }

  return {
    async getAiSettings() {
      const { status, body } = await get('/api/settings/ai');
      if (status < 200 || status >= 300) throw failureFor(status, body);
      return readAiSettings(JSON.parse(body) as AiSettingsView);
    },
    async getRecordingAi(serverId) {
      const { status, body } = await get(`/api/recordings/${encodeURIComponent(serverId)}/ai`);
      if (status === 404) return null;
      if (status < 200 || status >= 300) throw failureFor(status, body);
      return readRecordingAi(JSON.parse(body) as RecordingAiView);
    },
  };
}
