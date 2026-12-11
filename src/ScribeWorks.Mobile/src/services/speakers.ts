import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import type { SpeakersApi } from '../core/speakers/SpeakersApi';
import { createHttpSpeakersApi } from '../speakers/httpSpeakersApi';
import { expoHttpPorts } from '../upload/expoHttpPorts';

export function createSpeakers(session: SessionStore, authHeaders: AuthHeaderSource): SpeakersApi {
  return createHttpSpeakersApi(session, expoHttpPorts, authHeaders);
}
