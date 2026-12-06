import { describe, expect, it } from 'vitest';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { SummaryCard } from '../core/summary/types';
import { ApiFailure, type RecordingsApi } from '../core/upload/RecordingsApi';
import { golden } from './goldenShape';
import { createHttpRecordingsApi, type HttpPorts } from './httpRecordingsApi';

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
  const ports: HttpPorts = {
    fetch: async (url, init) => {
      calls.push({ url: String(url), init });
      const a = answer();
      if (a instanceof Error) throw a;
      return new Response(a.body === undefined ? '' : JSON.stringify(a.body), { status: a.status });
    },
    uploadFile: async (url, uri, options) => {
      calls.push({ url, init: { method: options.method, headers: options.headers, body: uri } });
      const a = answer();
      if (a instanceof Error) throw a;
      return { status: a.status, body: JSON.stringify(a.body ?? '') };
    },
  };
  return { api: createHttpRecordingsApi(session, ports), calls };
}

const failure = async (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (e: unknown) => (e instanceof ApiFailure ? e.kind : 'other'),
  );

const request = golden('recordings/create-request.json') as never;
const attempts: [string, (api: RecordingsApi) => Promise<unknown>][] = [
  ['create', (api) => api.createRecording(request)],
  ['audio', (api) => api.putAudio('id1', 'file:///a.ogg', 'audio/ogg')],
];

describe('api', () => {
  it('maps failures', async () => {
    const cases: [ReturnType<typeof answerFor>, string][] = [
      [answerFor(new TypeError('Network request failed')), 'offline'],
      [answerFor({ status: 401 }), 'unauthorized'],
      [answerFor({ status: 403, body: { error: 'pending_approval' } }), 'pending'],
      [answerFor({ status: 403, body: { error: 'rejected' } }), 'rejected'],
      [answerFor({ status: 403, body: { error: 'admins_only' } }), 'client'],
      [answerFor({ status: 400, body: { error: 'bad' } }), 'client'],
      [answerFor({ status: 503 }), 'server'],
    ];
    for (const [, attempt] of attempts) {
      for (const [answer, kind] of cases) {
        const { api } = apiWith(() => answer);
        expect(await failure(attempt(api))).toBe(kind);
      }
    }
  });

  it('createRequester sends every call under /api/app/', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: {} }));
    await api.me();
    await api.listShared();
    expect(calls.map((c) => c.url)).toEqual([
      'https://scribe.example.com/api/app/me',
      'https://scribe.example.com/api/app/recordings?owner=others',
    ]);
  });

  it('audio uri is under /api/app/', () => {
    const { api } = apiWith(() => ({ status: 200 }));
    expect(api.audioSource('r1').uri).toBe(
      'https://scribe.example.com/api/app/recordings/r1/audio',
    );
  });

  it('request matches golden', async () => {
    const { api, calls } = apiWith(() => ({
      status: 201,
      body: golden('recordings/create-response.json'),
    }));
    const result = await api.createRecording(request);
    expect(result).toEqual({
      id: (golden('recordings/create-response.json') as { id: string }).id,
      created: true,
    });
    expect(calls[0].url).toBe('https://scribe.example.com/api/app/recordings');
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[0].init?.headers).toMatchObject({ Authorization: 'Bearer swd_secret' });
    expect(JSON.parse(calls[0].init?.body as string)).toEqual(
      golden('recordings/create-request.json'),
    );
  });

  it('api: 200 means the recording existed, audio is a raw PUT', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: { id: 'x', hasAudio: false } }));
    expect((await api.createRecording(request)).created).toBe(false);
    await api.putAudio('x', 'file:///a.ogg', 'audio/ogg');
    expect(calls[1].url).toBe('https://scribe.example.com/api/app/recordings/x/audio');
    expect(calls[1].init?.method).toBe('PUT');
    expect(calls[1].init?.headers).toMatchObject({ 'Content-Type': 'audio/ogg' });
  });

  it('listShared asks for owner=others with the bearer', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: { rows: [], counts: {} } }));
    await api.listShared();
    expect(calls[0].url).toBe('https://scribe.example.com/api/app/recordings?owner=others');
    expect(calls[0].init?.headers).toMatchObject({ Authorization: 'Bearer swd_secret' });
  });

  it('getRecording maps 404 to a client failure and reads the page otherwise', async () => {
    const missing = apiWith(() => ({ status: 404, body: { error: 'not_found' } }));
    const error = await missing.api.getRecording('r1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiFailure);
    expect(error).toMatchObject({ kind: 'client', status: 404 });

    const found = apiWith(() => ({ status: 200, body: { id: 'r1' } }));
    expect(await found.api.getRecording('r1')).toEqual({ id: 'r1' });
    expect(found.calls[0].url).toBe('https://scribe.example.com/api/app/recordings/r1');
  });

  it('audioSource is the stream with the bearer and never download=1', () => {
    const { api } = apiWith(() => ({ status: 200 }));
    const source = api.audioSource('r 1');
    expect(source.uri).toBe('https://scribe.example.com/api/app/recordings/r%201/audio');
    expect(source.uri).not.toContain('download');
    expect(source.headers).toEqual({ Authorization: 'Bearer swd_secret' });
  });

  it('api: signed out never calls the server', async () => {
    const calls: string[] = [];
    const out = createHttpRecordingsApi(createFakeSessionStore(null), {
      fetch: async (url) => {
        calls.push(String(url));
        return new Response('');
      },
      uploadFile: async () => ({ status: 200, body: '' }),
    });
    expect(await failure(out.me())).toBe('unauthorized');
    expect(calls).toEqual([]);
  });
});

describe('getSummary', () => {
  it('getSummary parses the ready card', async () => {
    const card = golden('summaries/summary-card-ready.json');
    const { api, calls } = apiWith(() => ({ status: 200, body: card }));
    const result: SummaryCard = await api.getSummary('rec 1');
    expect(result).toEqual(card);
    expect(result.state).toBe('ready');
    expect(result.sections[0].items[0].atLabel).toBe('04:12');
    expect(calls[0].url).toBe('https://scribe.example.com/api/app/recordings/rec%201/summary');
    expect(calls[0].init?.headers).toMatchObject({ Authorization: 'Bearer swd_secret' });
  });

  it('getSummary maps 404 to client and no network to offline', async () => {
    const notFound = apiWith(() => ({
      status: 404,
      body: golden('summaries/error-not-found.json'),
    }));
    expect(await failure(notFound.api.getSummary('x'))).toBe('client');
    const down = apiWith(() => new TypeError('Network request failed'));
    expect(await failure(down.api.getSummary('x'))).toBe('offline');
  });
});

function answerFor(a: { status: number; body?: unknown } | Error) {
  return a;
}
