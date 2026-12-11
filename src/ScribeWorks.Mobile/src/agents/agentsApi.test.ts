import { describe, expect, it } from 'vitest';
import { createFakeAuthHeaderSource } from '../auth/fakeAuthHeaderSource';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { golden, shapeDiff } from '../upload/goldenShape';
import { createAgentsApi } from './agentsApi';

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com/',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: golden('identity/me.json') as never,
});

describe('agentsApi', () => {
  it('sends the device bearer and parses the golden', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const api = createAgentsApi(
      session,
      {
        fetch: async (url, init) => {
          calls.push({ url: String(url), init });
          return new Response(JSON.stringify(golden('agents/agents-page.json')), { status: 200 });
        },
      },
      createFakeAuthHeaderSource(session),
    );
    const page = await api.get();
    expect(calls[0].url).toBe('https://scribe.example.com/api/app/agents');
    expect(calls[0].init?.headers).toMatchObject({ Authorization: 'Bearer swd_secret' });
    expect(page.agents).toHaveLength(2);
    expect(page.summaryLabel).toBe('Claude used today 10:41');
    expect(shapeDiff(page, golden('agents/agents-page.json'))).toEqual([]);
  });
});
