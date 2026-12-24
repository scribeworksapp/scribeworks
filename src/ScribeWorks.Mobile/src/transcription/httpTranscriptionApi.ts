import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import type {
  CloudSpeechConsentRequest,
  TranscribeOnServerRequest,
  TranscriptionApi,
  TranscriptionOptions,
} from '../core/transcription/TranscriptionApi';
import { readOptions, readStatus } from '../core/transcription/readTranscription';
import type { ServerTranscriptionStatus } from '../core/upload/RecordingsApi';
import { createRequester, type HttpPorts } from '../upload/httpRecordingsApi';

const jsonHeaders = { 'Content-Type': 'application/json' };

export function createHttpTranscriptionApi(
  session: SessionStore,
  ports: Pick<HttpPorts, 'fetch'>,
  authHeaders: AuthHeaderSource,
): TranscriptionApi {
  const { send } = createRequester(session, ports, authHeaders);
  return {
    async getOptions() {
      const { body } = await send('/api/settings/transcription');
      return readOptions(JSON.parse(body) as TranscriptionOptions);
    },
    async giveConsent(providerId) {
      const request: CloudSpeechConsentRequest = { providerId };
      const { body } = await send('/api/settings/transcription/consent', {
        method: 'PUT',
        headers: jsonHeaders,
        body: JSON.stringify(request),
      });
      return readOptions(JSON.parse(body) as TranscriptionOptions);
    },
    async transcribeOnServer(serverId, model) {
      const request: TranscribeOnServerRequest = { model: model ?? null };
      const { body } = await send(`/api/recordings/${encodeURIComponent(serverId)}/transcription`, {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify(request),
      });
      return readStatus(JSON.parse(body) as ServerTranscriptionStatus);
    },
  };
}
