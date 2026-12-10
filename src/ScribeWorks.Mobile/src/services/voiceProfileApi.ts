import type { SessionStore } from '../core/session/SessionStore';
import type { VoiceProfileApi } from '../core/voice/VoiceProfileApi';
import { createFakeVoiceProfileApi } from '../core/voice/fakeVoiceProfileApi';

// TODO: an HTTP client for the voice profile calls, signed with the session's secret.
export const createVoiceProfileApi: (session: SessionStore) => VoiceProfileApi = () =>
  createFakeVoiceProfileApi();
