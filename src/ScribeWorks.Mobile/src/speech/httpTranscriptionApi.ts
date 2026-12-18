import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import type { TranscriptionApi } from '../core/transcribe/TranscriptionApi';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { appUrl } from '../upload/appUrl';
import type { HttpPorts } from '../upload/httpRecordingsApi';

export function createHttpTranscriptionApi(
  session: SessionStore,
  ports: Pick<HttpPorts, 'fetch'>,
  authHeaders: AuthHeaderSource,
): TranscriptionApi {
  return {
    async transcribe(body, signal) {
      const s = session.get();
      if (!s) throw new ApiFailure('unauthorized', undefined, 'Signed out');
      const auth = await authHeaders.headers();
      let response: Response;
      try {
        response = await ports.fetch(
          appUrl(s.serverUrl.replace(/\/+$/, ''), '/api/transcriptions'),
          {
            method: 'POST',
            headers: { ...auth, 'Content-Type': 'application/json' },
            body,
            signal,
          },
        );
      } catch {
        throw new ApiFailure('offline', undefined, 'No connection to the server');
      }
      return { status: response.status, body: await response.text() };
    },
  };
}
