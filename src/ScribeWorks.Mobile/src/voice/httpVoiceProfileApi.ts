import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import {
  readChunkResult,
  readPhoneVoiceProfile,
  readVoiceProfilePage,
  readVoiceTestResult,
} from '../core/voice/readVoice';
import type { VoiceProfileApi } from '../core/voice/VoiceProfileApi';
import type {
  ChunkResult,
  ConsentResponse,
  PhoneVoiceProfile,
  VoiceProfilePage,
  VoiceTestResult,
} from '../core/voice/types';
import { appUrl } from '../upload/appUrl';
import {
  createRequester,
  failureFor,
  type FileUploadResult,
  type HttpPorts,
} from '../upload/httpRecordingsApi';

const jsonHeaders = { 'Content-Type': 'application/json' };

// The person's own voice profile calls (V2), signed with the session's bearer. Failures are ApiFailure as in
// httpRecordingsApi; voiceErrorCode reads the V2 error code out of one. A print only ever comes back from phoneProfile.
export function createHttpVoiceProfileApi(
  session: SessionStore,
  ports: HttpPorts,
  authHeaders: AuthHeaderSource,
): VoiceProfileApi {
  const { current, send } = createRequester(session, ports, authHeaders);

  async function getJson<T>(path: string, init: RequestInit = {}): Promise<T> {
    const { body } = await send(path, init);
    return JSON.parse(body) as T;
  }

  // Streams the file as the raw body of a POST.
  async function postFile<T>(path: string, uri: string, mime: string): Promise<T> {
    const { base } = current();
    const auth = await authHeaders.headers();
    let result: FileUploadResult;
    try {
      result = await ports.uploadFile(appUrl(base, path), uri, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': mime },
      });
    } catch {
      throw new ApiFailure('offline', undefined, 'No connection to the server');
    }
    if (result.status < 200 || result.status >= 300) {
      throw failureFor(result.status, result.body);
    }
    return JSON.parse(result.body) as T;
  }

  return {
    page: async () => readVoiceProfilePage(await getJson<VoiceProfilePage>('/api/voice-profile')),
    consent: (request) =>
      getJson<ConsentResponse>('/api/voice-profile/consent', {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify(request),
      }),
    chunk: async (consentId, step, fileUri, mime) =>
      readChunkResult(
        await postFile<ChunkResult>(
          `/api/voice-profile/chunks?consentId=${encodeURIComponent(consentId)}&step=${step}`,
          fileUri,
          mime,
        ),
      ),
    create: async (consentId) =>
      readVoiceProfilePage(
        await getJson<VoiceProfilePage>('/api/voice-profile', {
          method: 'POST',
          headers: jsonHeaders,
          body: JSON.stringify({ consentId }),
        }),
      ),
    test: async (fileUri, mime) =>
      readVoiceTestResult(
        await postFile<VoiceTestResult>('/api/voice-profile/test', fileUri, mime),
      ),
    remove: async (removeNames = false) =>
      readVoiceProfilePage(
        await getJson<VoiceProfilePage>(
          removeNames ? '/api/voice-profile?removeNames=true' : '/api/voice-profile',
          { method: 'DELETE' },
        ),
      ),
    signShared: async (request) =>
      readVoiceProfilePage(
        await getJson<VoiceProfilePage>('/api/voice-profile/shared-consent', {
          method: 'POST',
          headers: jsonHeaders,
          body: JSON.stringify(request),
        }),
      ),
    ownOnly: async (removeNames) =>
      readVoiceProfilePage(
        await getJson<VoiceProfilePage>('/api/voice-profile/own-only', {
          method: 'POST',
          headers: jsonHeaders,
          body: JSON.stringify({ removeNames }),
        }),
      ),
    phoneProfile: async (have) =>
      readPhoneVoiceProfile(
        await getJson<PhoneVoiceProfile>(
          have === null
            ? '/api/voice-profile/phone'
            : `/api/voice-profile/phone?have=${encodeURIComponent(have)}`,
        ),
      ),
  };
}
