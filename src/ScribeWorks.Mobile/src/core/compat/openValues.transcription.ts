import { createFakeAuthHeaderSource } from '../../auth/fakeAuthHeaderSource';
import { createHttpTranscriptionApi } from '../../transcription/httpTranscriptionApi';
import type { HttpPorts } from '../../upload/httpRecordingsApi';
import { createFakeSessionStore } from '../session/fakeSessionStore';
import type { TranscriptionApi } from '../transcription/TranscriptionApi';
import type { OpenValueRow } from './openValuesTable';

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com/',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: { id: 'u1' } as never,
});

// The client against a server that answers every call with this reply.
function client(reply: unknown): TranscriptionApi {
  const body = JSON.stringify(reply);
  const ports: Pick<HttpPorts, 'fetch'> = {
    fetch: async () => new Response(body, { status: 200 }),
  };
  return createHttpTranscriptionApi(session, ports, createFakeAuthHeaderSource(session));
}

export const transcriptionOpenValues: OpenValueRow[] = [
  {
    field: 'SpeechModelOptionView.where',
    golden: 'transcription/options.json',
    path: ['models', 0, 'where'],
    read: (reply) => client(reply).getOptions(),
  },
];
