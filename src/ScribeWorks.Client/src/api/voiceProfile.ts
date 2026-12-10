// V2: the signed-in person's own voice profile. Each call resolves to the V2 shape or rejects with the
// ApiError the client throws, whose message is the error code (voice_profiles_off, consent_incomplete,
// consent_outdated, consent_unknown, bad_audio, not_enough_speech, no_profile).
import { api } from './client';
import type {
  ChunkResult,
  ConsentRequest,
  ConsentResponse,
  CreateProfileRequest,
  TestResult,
  VoiceProfilePage,
} from './voiceProfileTypes';

// A link target for the download, not a fetch.
export const consentRecordUrl = '/api/voice-profile/consent-record';

export const getVoiceProfile = () => api.get<VoiceProfilePage>('/api/voice-profile');

export const giveConsent = (request: ConsentRequest) =>
  api.post<ConsentResponse>('/api/voice-profile/consent', request);

export const sendChunk = (consentId: string, step: number, blob: Blob) =>
  api.sendBlob<ChunkResult>(
    'POST',
    `/api/voice-profile/chunks?consentId=${encodeURIComponent(consentId)}&step=${step}`,
    blob,
  );

export const createProfile = (consentId: string) =>
  api.post<VoiceProfilePage>('/api/voice-profile', { consentId } satisfies CreateProfileRequest);

export const testVoice = (blob: Blob) =>
  api.sendBlob<TestResult>('POST', '/api/voice-profile/test', blob);

export const deleteVoiceProfile = () => api.del<VoiceProfilePage>('/api/voice-profile');
