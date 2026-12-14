import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type {
  ImproveTranscriptionApi,
  ImproveTranscriptionView,
  SetImproveTranscriptionRequest,
} from '../core/account/ImproveTranscriptionApi';
import type { SessionStore } from '../core/session/SessionStore';
import { createRequester, type HttpPorts } from '../upload/httpRecordingsApi';

const path = '/api/settings/improve-transcription';

export function createHttpImproveTranscriptionApi(
  session: SessionStore,
  ports: Pick<HttpPorts, 'fetch'>,
  authHeaders: AuthHeaderSource,
): ImproveTranscriptionApi {
  const { send } = createRequester(session, ports, authHeaders);
  return {
    async get() {
      const { body } = await send(path);
      return JSON.parse(body) as ImproveTranscriptionView;
    },
    async set(joined) {
      const request: SetImproveTranscriptionRequest = { joined };
      const { body } = await send(path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      return JSON.parse(body) as ImproveTranscriptionView;
    },
  };
}
