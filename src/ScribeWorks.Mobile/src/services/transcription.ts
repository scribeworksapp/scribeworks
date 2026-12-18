import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import type { TranscriptionApi } from '../core/transcribe/TranscriptionApi';
import { createHttpTranscriptionApi } from '../speech/httpTranscriptionApi';
import { expoHttpPorts } from '../upload/expoHttpPorts';

export function createTranscription(
  session: SessionStore,
  authHeaders: AuthHeaderSource,
): TranscriptionApi {
  return createHttpTranscriptionApi(session, expoHttpPorts, authHeaders);
}
