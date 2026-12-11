import { describe, expect, it } from 'vitest';
import { createFakeAuthHeaderSource } from '../auth/fakeAuthHeaderSource';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { golden, shapeDiff } from '../upload/goldenShape';
import { createHttpWebhooksApi } from './httpWebhooksApi';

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
    api: createHttpWebhooksApi(session, { fetch: fetchStub }, createFakeAuthHeaderSource(session)),
    calls,
  };
}

const failure = async (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (e: unknown) => (e instanceof ApiFailure ? e.kind : 'other'),
  );

describe('httpWebhooksApi', () => {
  it('httpWebhooksApi: summary matches summary.json', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: golden('webhooks/summary.json') }));

    const summary = await api.summary();

    expect(calls[0].url).toBe('https://scribe.example.com/api/app/webhooks/summary');
    expect(calls[0].init?.headers).toMatchObject({ Authorization: 'Bearer swd_secret' });
    expect(summary).toEqual(golden('webhooks/summary.json'));
    expect(shapeDiff(summary, golden('webhooks/summary.json'))).toEqual([]);
  });

  it('webhooks calls are under /api/app/', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: golden('webhooks/summary.json') }));
    await api.summary();
    await api.setSendToWebhooks('r1', true);
    expect(calls.every((c) => c.url.startsWith('https://scribe.example.com/api/app/'))).toBe(true);
  });

  it('httpWebhooksApi: setSendToWebhooks puts { send }', async () => {
    const { api, calls } = apiWith(() => ({
      status: 200,
      body: golden('webhooks/recording-webhooks.json'),
    }));

    await api.setSendToWebhooks('rec/1', false);

    expect(calls[0].url).toBe('https://scribe.example.com/api/app/recordings/rec%2F1/webhooks');
    expect(calls[0].init?.method).toBe('PUT');
    expect(calls[0].init?.headers).toMatchObject({ Authorization: 'Bearer swd_secret' });
    expect(JSON.parse(calls[0].init?.body as string)).toEqual(golden('webhooks/send-request.json'));
  });

  it('httpWebhooksApi: a 401 is an unauthorized failure and no network is offline', async () => {
    for (const attempt of [
      (api: ReturnType<typeof apiWith>['api']) => api.summary(),
      (api: ReturnType<typeof apiWith>['api']) => api.setSendToWebhooks('x', true),
    ]) {
      expect(await failure(attempt(apiWith(() => ({ status: 401 })).api))).toBe('unauthorized');
      expect(
        await failure(attempt(apiWith(() => new TypeError('Network request failed')).api)),
      ).toBe('offline');
      expect(await failure(attempt(apiWith(() => ({ status: 404 })).api))).toBe('client');
      expect(await failure(attempt(apiWith(() => ({ status: 503 })).api))).toBe('server');
    }
  });
});
