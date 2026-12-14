import { describe, expect, it } from 'vitest';
import { createFakeAuthHeaderSource } from '../auth/fakeAuthHeaderSource';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { voiceErrorCode } from '../core/voice/voiceErrorCode';
import { golden, shapeDiff } from '../upload/goldenShape';
import { createHttpImproveTranscriptionApi } from './httpImproveTranscriptionApi';

const dir = 'improve-transcription';
const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com/',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: golden('identity/me.json') as never,
});

interface Call {
  url: string;
  init?: RequestInit;
}

function apiWith(answer: () => { status: number; body?: unknown } | Error) {
  const calls: Call[] = [];
  const fetchStub: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const a = answer();
    if (a instanceof Error) throw a;
    return new Response(a.body === undefined ? '' : JSON.stringify(a.body), { status: a.status });
  };
  return {
    api: createHttpImproveTranscriptionApi(
      session,
      { fetch: fetchStub },
      createFakeAuthHeaderSource(session),
    ),
    calls,
  };
}

const caught = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (e: unknown) => e,
  );

describe('httpImproveTranscriptionApi', () => {
  it.each([
    'improve-transcription.json',
    'improve-transcription-not-joined.json',
    'improve-transcription-no-audio.json',
    'improve-transcription-off.json',
  ])('httpImproveTranscriptionApi: get parses %s', async (file) => {
    const { api, calls } = apiWith(() => ({ status: 200, body: golden(`${dir}/${file}`) }));

    const view = await api.get();

    expect(calls[0].url).toBe('https://scribe.example.com/api/app/settings/improve-transcription');
    expect(calls[0].init?.headers).toMatchObject({ Authorization: 'Bearer swd_secret' });
    expect(view).toEqual(golden(`${dir}/${file}`));
    expect(shapeDiff(view, golden(`${dir}/${file}`))).toEqual([]);
  });

  it('httpImproveTranscriptionApi: set PUTs set-request.json and returns the view', async () => {
    const { api, calls } = apiWith(() => ({
      status: 200,
      body: golden(`${dir}/improve-transcription.json`),
    }));

    const view = await api.set(true);

    expect(calls[0].init?.method).toBe('PUT');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual(golden(`${dir}/set-request.json`));
    expect(view).toEqual(golden(`${dir}/improve-transcription.json`));
  });

  it.each(['error-no-audio-on-server.json', 'error-improve-transcription-off.json'])(
    'httpImproveTranscriptionApi: a 409 with %s carries the code',
    async (file) => {
      const body = golden(`${dir}/${file}`) as { error: string };
      const { api } = apiWith(() => ({ status: 409, body }));

      const error = await caught(api.set(true));

      expect(error).toBeInstanceOf(ApiFailure);
      expect((error as ApiFailure).kind).toBe('client');
      expect((error as ApiFailure).status).toBe(409);
      expect(voiceErrorCode(error)).toBe(body.error);
    },
  );

  it('httpImproveTranscriptionApi: a network error is offline', async () => {
    const { api } = apiWith(() => new Error('network'));
    expect(((await caught(api.get())) as ApiFailure).kind).toBe('offline');
  });
});
