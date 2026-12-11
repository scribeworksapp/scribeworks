import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import type { VoiceProfileApi } from '../core/voice/VoiceProfileApi';
import { expoHttpPorts } from '../upload/expoHttpPorts';
import { createHttpVoiceProfileApi } from '../voice/httpVoiceProfileApi';

export const createVoiceProfileApi: (
  session: SessionStore,
  authHeaders: AuthHeaderSource,
) => VoiceProfileApi = (session, authHeaders) =>
  createHttpVoiceProfileApi(session, expoHttpPorts, authHeaders);
