import type { SpeakersApi } from '../core/speakers/SpeakersApi';
import { createHttpSpeakersApi } from '../speakers/httpSpeakersApi';
import { expoHttpPorts } from '../upload/expoHttpPorts';
import type { SessionStore } from '../core/session/SessionStore';

export function createSpeakers(session: SessionStore): SpeakersApi {
  return createHttpSpeakersApi(session, expoHttpPorts);
}
