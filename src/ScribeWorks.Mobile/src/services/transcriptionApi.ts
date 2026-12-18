import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import type { TranscriptionApi } from '../core/transcription/TranscriptionApi';
import { createHttpTranscriptionApi } from '../transcription/httpTranscriptionApi';
import { expoHttpPorts } from '../upload/expoHttpPorts';

export function createTranscriptionApi(
  session: SessionStore,
  authHeaders: AuthHeaderSource,
): TranscriptionApi {
  return createHttpTranscriptionApi(session, expoHttpPorts, authHeaders);
}
