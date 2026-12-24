import { createFakeAuthHeaderSource } from '../../auth/fakeAuthHeaderSource';
import { createHttpVoiceProfileApi } from '../../voice/httpVoiceProfileApi';
import { createFakeSessionStore } from '../session/fakeSessionStore';
import type { HttpPorts } from '../../upload/httpRecordingsApi';
import type { VoiceProfileApi } from '../voice/VoiceProfileApi';
import type { OpenValueRow } from './openValuesTable';

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com/',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: { id: 'u1' } as never,
});

// The client against a server that answers every call with this reply.
function client(reply: unknown): VoiceProfileApi {
  const body = JSON.stringify(reply);
  const ports: HttpPorts = {
    fetch: async () => new Response(body, { status: 200 }),
    uploadFile: async () => ({ status: 200, body }),
  };
  return createHttpVoiceProfileApi(session, ports, createFakeAuthHeaderSource(session));
}

const pageGolden = 'voice-profiles/voice-profile-page-ready.json';

export const voiceOpenValues: OpenValueRow[] = [
  {
    field: 'VoiceProfilePage.state',
    golden: pageGolden,
    path: ['state'],
    read: (reply) => client(reply).page(),
  },
  {
    field: 'SharedVoiceView.state',
    golden: 'voice-profiles/voice-profile-page-ready-shared-everyone.json',
    path: ['shared', 'state'],
    read: (reply) => client(reply).page(),
  },
  {
    field: 'VoicePlace.kind',
    golden: pageGolden,
    path: ['places', 0, 'kind'],
    read: (reply) => client(reply).page(),
  },
  {
    field: 'ChunkResult.reason',
    golden: 'voice-profiles/chunk-result-rejected.json',
    path: ['reason'],
    read: (reply) => client(reply).chunk('c1', 1, 'file:///part.m4a', 'audio/mp4'),
  },
  {
    field: 'TestResult.strength',
    golden: 'voice-profiles/test-result.json',
    path: ['strength'],
    read: (reply) => client(reply).test('file:///test.m4a', 'audio/mp4'),
  },
  {
    field: 'PhoneVoiceProfile.state',
    golden: 'voice-profiles/phone-voice-profile-ready.json',
    path: ['state'],
    read: (reply) => client(reply).phoneProfile(null),
  },
];
