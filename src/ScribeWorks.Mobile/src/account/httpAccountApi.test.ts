import { describe, expect, it } from 'vitest';
import { createFakeAuthHeaderSource } from '../auth/fakeAuthHeaderSource';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { golden, shapeDiff } from '../upload/goldenShape';
import type { HttpPorts } from '../upload/httpRecordingsApi';
import { createHttpAccountApi } from './httpAccountApi';

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com/',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: golden('identity/me.json') as never,
});

function apiAnswering(answer: () => Response | Error) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const ports: Pick<HttpPorts, 'fetch'> = {
    fetch: async (url, init) => {
      calls.push({ url: String(url), init });
      const a = answer();
      if (a instanceof Error) throw a;
      return a;
    },
  };
  return { calls, api: createHttpAccountApi(session, ports, createFakeAuthHeaderSource(session)) };
}

describe('httpAccountApi', () => {
  it('httpAccountApi makes the three calls', async () => {
    const options = apiAnswering(() => Response.json(golden('identity/auth-options.json')));
    const body = await options.api.options();
    expect(shapeDiff(body, golden('identity/auth-options.json'))).toEqual([]);
    expect(options.calls).toEqual([
      {
        url: 'https://scribe.example.com/api/app/auth/options',
        init: { headers: { Authorization: 'Bearer swd_secret' } },
      },
    ]);

    const devices = apiAnswering(() =>
      Response.json(golden('device-sign-in/device-sessions.json')),
    );
    const rows = await devices.api.devices();
    expect(rows.devices.find((d) => d.current)?.deviceName).toBe('Pixel 9');
    expect(devices.calls[0]?.url).toBe('https://scribe.example.com/api/app/auth/device-sessions');

    const end = apiAnswering(() => new Response(null, { status: 204 }));
    await end.api.endThisSession();
    expect(end.calls).toEqual([
      {
        url: 'https://scribe.example.com/api/app/auth/device-sessions/current',
        init: { method: 'DELETE', headers: { Authorization: 'Bearer swd_secret' } },
      },
    ]);
  });

  it('httpAccountApi throws ApiFailure when refused and when offline', async () => {
    const refused = apiAnswering(() => new Response('{"error":"x"}', { status: 401 }));
    await expect(refused.api.options()).rejects.toMatchObject({
      name: 'ApiFailure',
      kind: 'unauthorized',
    });
    const server = apiAnswering(() => new Response('', { status: 500 }));
    await expect(server.api.devices()).rejects.toMatchObject({ kind: 'server', status: 500 });
    const offline = apiAnswering(() => new TypeError('Network request failed'));
    await expect(offline.api.endThisSession()).rejects.toBeInstanceOf(ApiFailure);
    await expect(offline.api.endThisSession()).rejects.toMatchObject({ kind: 'offline' });
  });
});
