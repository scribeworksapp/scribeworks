import { describe, expect, it } from 'vitest';
import { createAuthHeaderSource } from '../auth/createAuthHeaderSource';
import { createFakeAuthHeaderSource } from '../auth/fakeAuthHeaderSource';
import { SCRIBEWORKS_KEY_HEADER } from '../auth/requestHeaders';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createFakeEntraSignIn } from '../signIn/entra/fakeEntraSignIn';
import { createFakeEntraTokenStore } from '../signIn/entra/fakeEntraTokenStore';
import { fakeAppProxy } from '../testing/fakeAppProxy';
import type { SummaryCard } from '../core/summary/types';
import { ApiFailure, type RecordingsApi } from '../core/upload/RecordingsApi';
import { golden, shapeDiff } from './goldenShape';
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
      // A 204 has no body at all.
      if (a.status === 204) return new Response(null, { status: 204 });
      return new Response(a.body === undefined ? '' : JSON.stringify(a.body), { status: a.status });
    },
    uploadFile: async (url, uri, options) => {
      calls.push({ url, init: { method: options.method, headers: options.headers, body: uri } });
      const a = answer();
      if (a instanceof Error) throw a;
      return { status: a.status, body: JSON.stringify(a.body ?? '') };
    },
  };
  return {
    api: createHttpRecordingsApi(session, ports, createFakeAuthHeaderSource(session)),
    calls,
  };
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
    const replies = [golden('identity/me.json'), golden('recordings/recordings-page.json')];
    const { api, calls } = apiWith(() => ({ status: 200, body: replies[calls.length - 1] }));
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

  it('putPhoneSpeakers sends the C6 golden', async () => {
    const { api, calls } = apiWith(() => ({ status: 204 }));
    const body = golden('speakers/phone-speakers-request.json') as never;
    await api.putPhoneSpeakers('r 1', body);
    expect(calls[0].url).toBe('https://scribe.example.com/api/app/recordings/r%201/speakers/phone');
    expect(calls[0].init?.method).toBe('PUT');
    expect(calls[0].init?.headers).toMatchObject({
      Authorization: 'Bearer swd_secret',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(calls[0].init?.body as string)).toEqual(body);
  });

  it('putPhoneSpeakers fails with an ApiFailure on a 409 and on a network error', async () => {
    const body = golden('speakers/phone-speakers-request.json') as never;
    const conflict = apiWith(() => ({ status: 409, body: { error: 'conflict' } }));
    expect(await failure(conflict.api.putPhoneSpeakers('r1', body))).toBe('client');
    const down = apiWith(() => new TypeError('Network request failed'));
    expect(await failure(down.api.putPhoneSpeakers('r1', body))).toBe('offline');
  });

  it('replaceTranscript sends the K7 golden as a PUT to the transcript route', async () => {
    const { api, calls } = apiWith(() => ({ status: 204 }));
    const body = golden('recordings/replace-transcript-request.json') as never;
    await api.replaceTranscript('r 1', body);
    expect(calls[0].url).toBe('https://scribe.example.com/api/app/recordings/r%201/transcript');
    expect(calls[0].init?.method).toBe('PUT');
    expect(calls[0].init?.headers).toMatchObject({
      Authorization: 'Bearer swd_secret',
      'Content-Type': 'application/json',
    });
    const sent = JSON.parse(calls[0].init?.body as string);
    expect(sent).toEqual(body);
    expect(shapeDiff(sent, body)).toEqual([]);
  });

  it('replaceTranscript maps a 409 to server (retried) and a 404 to client (not retried)', async () => {
    const body = golden('recordings/replace-transcript-request.json') as never;
    const busy = apiWith(() => ({ status: 409, body: { error: 'transcript_busy' } }));
    const busyError = await busy.api.replaceTranscript('r1', body).catch((e: unknown) => e);
    expect(busyError).toMatchObject({ kind: 'server', status: 409 });
    const missing = apiWith(() => ({ status: 404, body: { error: 'not_found' } }));
    const missingError = await missing.api.replaceTranscript('r1', body).catch((e: unknown) => e);
    expect(missingError).toMatchObject({ kind: 'client', status: 404 });
    const down = apiWith(() => new TypeError('Network request failed'));
    expect(await failure(down.api.replaceTranscript('r1', body))).toBe('offline');
  });

  it('create request with speakers matches the C5 golden', async () => {
    const { api, calls } = apiWith(() => ({
      status: 201,
      body: golden('recordings/create-response.json'),
    }));
    const withSpeakers = golden('recordings/create-request-speakers.json') as never;
    await api.createRecording(withSpeakers);
    expect(JSON.parse(calls[0].init?.body as string)).toEqual(withSpeakers);
  });

  it('listMine asks for owner=mine and reads the names', async () => {
    const page = golden('recordings/recordings-page.json') as {
      rows: { id: string; title: string }[];
    };
    const { api, calls } = apiWith(() => ({ status: 200, body: page }));
    expect(await api.listMine()).toEqual(page.rows.map(({ id, title }) => ({ id, title })));
    expect(calls[0].url).toBe('https://scribe.example.com/api/app/recordings?owner=mine');
  });

  it('listShared asks for owner=others with the bearer', async () => {
    const { api, calls } = apiWith(() => ({
      status: 200,
      body: golden('recordings/recordings-page.json'),
    }));
    await api.listShared();
    expect(calls[0].url).toBe('https://scribe.example.com/api/app/recordings?owner=others');
    expect(calls[0].init?.headers).toMatchObject({ Authorization: 'Bearer swd_secret' });
  });

  it('getRecording maps 404 to a client failure and reads the page otherwise', async () => {
    const missing = apiWith(() => ({ status: 404, body: { error: 'not_found' } }));
    const error = await missing.api.getRecording('r1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiFailure);
    expect(error).toMatchObject({ kind: 'client', status: 404 });

    const page = golden('recordings/recording-page.json');
    const found = apiWith(() => ({ status: 200, body: page }));
    expect(await found.api.getRecording('r1')).toEqual(page);
    expect(found.calls[0].url).toBe('https://scribe.example.com/api/app/recordings/r1');
  });

  it('audioSource is the stream with the bearer and never download=1', () => {
    const { api } = apiWith(() => ({ status: 200 }));
    const source = api.audioSource('r 1');
    expect(source.uri).toBe('https://scribe.example.com/api/app/recordings/r%201/audio');
    expect(source.uri).not.toContain('download');
    expect(source.headers).toEqual({ Authorization: 'Bearer swd_secret' });
  });

  it('entra session sends Entra bearer and device key on API calls', async () => {
    const entraSession = createFakeSessionStore({
      serverUrl: 'https://scribe.example.com/',
      secret: 'swd_secret',
      deviceId: 'd1',
      me: golden('identity/me.json') as never,
      entra: {
        tenant: '11111111-2222-3333-4444-555555555555',
        clientId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        scope: 'https://scribe.example.com/user_impersonation',
      },
    });
    const authHeaders = createAuthHeaderSource(
      entraSession,
      createFakeEntraTokenStore({
        refreshToken: 'refresh',
        access: { accessToken: 'entra-access', expiresAt: 9_999_999_999 },
      }),
      createFakeEntraSignIn(),
      () => 0,
    );
    const calls: Call[] = [];
    const ports: HttpPorts = {
      fetch: async (url, init) => {
        calls.push({ url: String(url), init });
        return new Response(JSON.stringify({}), { status: 200 });
      },
      uploadFile: async (url, uri, options) => {
        calls.push({ url, init: { method: options.method, headers: options.headers, body: uri } });
        return { status: 200, body: '{}' };
      },
    };
    const api = createHttpRecordingsApi(entraSession, ports, authHeaders);
    await api.me();
    expect(calls[0].init?.headers).toMatchObject({
      Authorization: 'Bearer entra-access',
      [SCRIBEWORKS_KEY_HEADER]: 'swd_secret',
    });
    expect(api.audioSource('r1').headers).toEqual({
      Authorization: 'Bearer entra-access',
      [SCRIBEWORKS_KEY_HEADER]: 'swd_secret',
    });
  });

  it('api: signed out never calls the server', async () => {
    const calls: string[] = [];
    const signedOut = createFakeSessionStore(null);
    const out = createHttpRecordingsApi(
      signedOut,
      {
        fetch: async (url) => {
          calls.push(String(url));
          return new Response('');
        },
        uploadFile: async () => ({ status: 200, body: '' }),
      },
      createFakeAuthHeaderSource(signedOut),
    );
    expect(await failure(out.me())).toBe('unauthorized');
    expect(calls).toEqual([]);
  });
});

describe('Requester_ThroughFakeAppProxy_ShouldReachServer', () => {
  it('reaches inner only with the Entra bearer, and putAudio sends both headers', async () => {
    const entraSession = createFakeSessionStore({
      serverUrl: 'https://scribe.example.com/',
      secret: 'swd_secret',
      deviceId: 'd1',
      me: golden('identity/me.json') as never,
      entra: {
        tenant: '11111111-2222-3333-4444-555555555555',
        clientId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        scope: 'https://scribe.example.com/user_impersonation',
      },
    });
    const authHeaders = createAuthHeaderSource(
      entraSession,
      createFakeEntraTokenStore({
        refreshToken: 'refresh',
        access: { accessToken: 'entra-token', expiresAt: 9_999_999_999 },
      }),
      createFakeEntraSignIn(),
      () => 0,
    );
    const innerCalls: Call[] = [];
    const inner: typeof fetch = async (url, init) => {
      innerCalls.push({ url: String(url), init });
      return new Response(JSON.stringify({ signedIn: true }), { status: 200 });
    };
    const ports: HttpPorts = {
      fetch: fakeAppProxy({ token: 'entra-token', inner }),
      uploadFile: async (url, uri, options) => {
        innerCalls.push({
          url,
          init: { method: options.method, headers: options.headers, body: uri },
        });
        return { status: 200, body: '{}' };
      },
    };
    const api = createHttpRecordingsApi(entraSession, ports, authHeaders);
    await api.me();
    expect(innerCalls).toHaveLength(1);
    await api.putAudio('id1', 'file:///a.ogg', 'audio/ogg');
    expect(innerCalls[1].init?.headers).toMatchObject({
      Authorization: 'Bearer entra-token',
      [SCRIBEWORKS_KEY_HEADER]: 'swd_secret',
      'Content-Type': 'audio/ogg',
    });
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

describe('SCR-4 calls', () => {
  const settingsRequest = golden('cleanup-settings/request.json');

  it('each new call matches its golden', async () => {
    const checks: {
      name: string;
      golden: string;
      status?: number;
      call: (api: RecordingsApi) => Promise<unknown>;
      method: string;
      url: string;
      body?: unknown;
    }[] = [
      ...[
        'cleanup-page',
        'cleanup-none',
        'cleanup-off',
        'cleanup-not-set-up',
        'cleanup-queued',
        'cleanup-running',
        'cleanup-ready',
        'cleanup-kept-raw',
        'cleanup-vocabulary-changed',
        'cleanup-partial',
        'cleanup-failed',
      ].map((name) => ({
        name: `getCleanup ${name}`,
        golden: `cleanup/${name}.json`,
        call: (api: RecordingsApi) => api.getCleanup('rec 1'),
        method: 'GET',
        url: 'https://scribe.example.com/api/app/recordings/rec%201/cleanup',
      })),
      {
        name: 'startCleanup',
        golden: 'cleanup/cleanup-queued.json',
        status: 202,
        call: (api) => api.startCleanup('rec 1', { mode: 'polished', partIndex: null }),
        method: 'POST',
        url: 'https://scribe.example.com/api/app/recordings/rec%201/cleanup',
        body: golden('cleanup/request.json'),
      },
      {
        name: 'getPhoneVocabulary',
        golden: 'vocabulary/phone.json',
        call: (api) => api.getPhoneVocabulary(),
        method: 'GET',
        url: 'https://scribe.example.com/api/app/vocabulary/phone',
      },
      {
        name: 'addTerm',
        golden: 'vocabulary/add-result.json',
        status: 201,
        call: (api) => api.addTerm(golden('vocabulary/add-request.json') as never),
        method: 'POST',
        url: 'https://scribe.example.com/api/app/vocabulary',
        body: golden('vocabulary/add-request.json'),
      },
      {
        name: 'updateTerm',
        golden: 'vocabulary/term-row.json',
        call: (api) => api.updateTerm('t 1', golden('vocabulary/update-request.json') as never),
        method: 'PUT',
        url: 'https://scribe.example.com/api/app/vocabulary/t%201',
        body: golden('vocabulary/update-request.json'),
      },
      {
        name: 'getAffected',
        golden: 'vocabulary/affected.json',
        call: (api) => api.getAffected(['cube control', 'cube cuttle'], 'r1'),
        method: 'GET',
        url: 'https://scribe.example.com/api/app/vocabulary/affected?heard=cube+control&heard=cube+cuttle&exclude=r1',
      },
      ...['member', 'admin', 'not-set-up'].map((name) => ({
        name: `getCleanupSettings ${name}`,
        golden: `cleanup-settings/${name}.json`,
        call: (api: RecordingsApi) => api.getCleanupSettings(),
        method: 'GET',
        url: 'https://scribe.example.com/api/app/settings/cleanup',
      })),
      {
        name: 'putCleanupSettings',
        golden: 'cleanup-settings/member.json',
        call: (api) => api.putCleanupSettings(settingsRequest as never),
        method: 'PUT',
        url: 'https://scribe.example.com/api/app/settings/cleanup',
        body: settingsRequest,
      },
    ];
    for (const c of checks) {
      const body = golden(c.golden);
      const { api, calls } = apiWith(() => ({ status: c.status ?? 200, body }));
      const result = await c.call(api);
      expect(shapeDiff(result, body), c.name).toEqual([]);
      expect(result, c.name).toEqual(body);
      expect(calls[0].url, c.name).toBe(c.url);
      expect(calls[0].init?.method ?? 'GET', c.name).toBe(c.method);
      if (c.body !== undefined)
        expect(JSON.parse(String(calls[0].init?.body)), c.name).toEqual(c.body);
    }
  });

  it('a 403 throws the API error', async () => {
    const forbidden = golden('vocabulary/error-forbidden.json');
    const attemptsNew: ((api: RecordingsApi) => Promise<unknown>)[] = [
      (api) => api.getCleanup('r'),
      (api) => api.startCleanup('r'),
      (api) => api.getPhoneVocabulary(),
      (api) => api.addTerm(golden('vocabulary/add-request.json') as never),
      (api) => api.updateTerm('t', golden('vocabulary/update-request.json') as never),
      (api) => api.getAffected(['x']),
      (api) => api.getCleanupSettings(),
      (api) => api.putCleanupSettings({}),
    ];
    for (const attempt of attemptsNew) {
      const { api } = apiWith(() => ({ status: 403, body: forbidden }));
      const error = await attempt(api).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiFailure);
      expect(error).toMatchObject({ kind: 'client', status: 403 });
    }
  });

  it('a 409 on startCleanup is a client failure by status', async () => {
    const { api } = apiWith(() => ({
      status: 409,
      body: golden('cleanup/error-not-set-up.json'),
    }));
    expect(await api.startCleanup('r').catch((e: unknown) => e)).toMatchObject({
      kind: 'client',
      status: 409,
    });
  });
});
