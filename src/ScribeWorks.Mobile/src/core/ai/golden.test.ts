import { describe, expect, it } from 'vitest';
import { createFakeAuthHeaderSource } from '../../auth/fakeAuthHeaderSource';
import { createFakeSessionStore } from '../session/fakeSessionStore';
import { ApiFailure } from '../upload/RecordingsApi';
import { golden, shapeDiff } from '../../upload/goldenShape';
import type { HttpPorts } from '../../upload/httpRecordingsApi';
import { createFakeAiApi } from './fakeAiApi';
import { createHttpAiApi } from './httpAiApi';

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com/',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: golden('identity/me.json') as never,
});

function apiWith(answer: () => { status: number; body?: unknown } | Error) {
  const urls: string[] = [];
  const ports: HttpPorts = {
    fetch: async (url) => {
      urls.push(String(url));
      const a = answer();
      if (a instanceof Error) throw a;
      return new Response(a.body === undefined ? '' : JSON.stringify(a.body), { status: a.status });
    },
    uploadFile: async () => ({ status: 200, body: '' }),
  };
  return {
    api: createHttpAiApi(session, ports, createFakeAuthHeaderSource(session)),
    urls,
  };
}

describe('fake ai api against the golden files', () => {
  it('getAiSettings returns the shape of settings-member.json', async () => {
    const view = await createFakeAiApi().getAiSettings();

    expect(shapeDiff(view, golden('ai/settings-member.json'))).toEqual([]);
  });

  it('getRecordingAi returns the shape of recording-ai.json', async () => {
    const view = await createFakeAiApi().getRecordingAi('server-1');

    expect(shapeDiff(view, golden('ai/recording-ai.json'))).toEqual([]);
  });
});

describe('http ai api', () => {
  it('getAiSettings reads GET /api/settings/ai', async () => {
    const { api, urls } = apiWith(() => ({ status: 200, body: golden('ai/settings-member.json') }));

    const view = await api.getAiSettings();

    expect(urls).toEqual(['https://scribe.example.com/api/app/settings/ai']);
    expect(shapeDiff(view, golden('ai/settings-member.json'))).toEqual([]);
  });

  it('getRecordingAi reads GET /api/recordings/{id}/ai', async () => {
    const { api, urls } = apiWith(() => ({ status: 200, body: golden('ai/recording-ai.json') }));

    const view = await api.getRecordingAi('rec 1');

    expect(urls).toEqual(['https://scribe.example.com/api/app/recordings/rec%201/ai']);
    expect(shapeDiff(view, golden('ai/recording-ai.json'))).toEqual([]);
  });

  it('getRecordingAi_When404_ShouldReturnNull', async () => {
    const { api } = apiWith(() => ({ status: 404, body: { error: 'not_found' } }));

    expect(await api.getRecordingAi('rec-1')).toBeNull();
  });

  it('getRecordingAi_WhenServerFails_ShouldThrowApiFailure', async () => {
    const { api } = apiWith(() => ({ status: 500 }));

    await expect(api.getRecordingAi('rec-1')).rejects.toMatchObject({
      kind: 'server',
      status: 500,
    });
  });

  it('getAiSettings_WhenOffline_ShouldThrowOffline', async () => {
    const { api } = apiWith(() => new Error('down'));

    await expect(api.getAiSettings()).rejects.toBeInstanceOf(ApiFailure);
    await expect(api.getAiSettings()).rejects.toMatchObject({ kind: 'offline' });
  });
});
