import type { SessionStore } from '../core/session/SessionStore';
import type { VoiceProfileApi } from '../core/voice/VoiceProfileApi';
import { expoHttpPorts } from '../upload/expoHttpPorts';
import { createHttpVoiceProfileApi } from '../voice/httpVoiceProfileApi';

export const createVoiceProfileApi: (session: SessionStore) => VoiceProfileApi = (session) =>
  createHttpVoiceProfileApi(session, expoHttpPorts);
