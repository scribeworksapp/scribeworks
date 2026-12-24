import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { ImproveTranscriptionApi } from '../core/account/ImproveTranscriptionApi';
import type { SessionStore } from '../core/session/SessionStore';
import { createHttpImproveTranscriptionApi } from '../account/httpImproveTranscriptionApi';
import { expoHttpPorts } from '../upload/expoHttpPorts';

export function createImproveTranscription(
  session: SessionStore,
  authHeaders: AuthHeaderSource,
): ImproveTranscriptionApi {
  return createHttpImproveTranscriptionApi(session, expoHttpPorts, authHeaders);
}
