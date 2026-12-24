import { describe, expect, it } from 'vitest';
import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import { createFakeAuthHeaderSource } from '../auth/fakeAuthHeaderSource';
import { SCRIBEWORKS_KEY_HEADER } from '../auth/requestHeaders';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createEntraAuthHeaders, entraSession } from '../testing/entraTestAuth';
import { ApiFailure } from '../core/upload/RecordingsApi';
import type { ConsentRequest, SharedConsentRequest } from '../core/voice/types';
import { voiceErrorCode } from '../core/voice/voiceErrorCode';
import { golden, shapeDiff } from '../upload/goldenShape';
import type { HttpPorts } from '../upload/httpRecordingsApi';
import { createHttpVoiceProfileApi } from './httpVoiceProfileApi';

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com/',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: golden('identity/me.json') as never,
});

interface Call {
  url: string;
  method?: string;
  headers?: HeadersInit;
  body?: unknown;
}

type Answer = { status: number; body?: unknown } | Error;

function apiWith(answer: () => Answer, store = session, authHeaders?: AuthHeaderSource) {
  const calls: Call[] = [];
  const ports: HttpPorts = {
    fetch: async (url, init) => {
      calls.push({
        url: String(url),
        method: init?.method,
        headers: init?.headers,
        body: init?.body,
      });
      const a = answer();
      if (a instanceof Error) throw a;
      return new Response(a.body === undefined ? '' : JSON.stringify(a.body), { status: a.status });
    },
    uploadFile: async (url, uri, options) => {
      calls.push({ url, method: options.method, headers: options.headers, body: uri });
      const a = answer();
      if (a instanceof Error) throw a;
      return { status: a.status, body: JSON.stringify(a.body ?? '') };
    },
  };
  return {
    api: createHttpVoiceProfileApi(store, ports, authHeaders ?? createFakeAuthHeaderSource(store)),
    calls,
  };
}

const base = 'https://scribe.example.com/api/app/voice-profile';
const bearer = { Authorization: 'Bearer swd_secret' };
const page = golden('voice-profiles/voice-profile-page-ready.json');
const consentId = '6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f';

describe('httpVoiceProfileApi', () => {
  it('page GETs /api/voice-profile', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: page }));
    await api.page();
    expect(calls).toEqual([{ url: base, method: undefined, headers: bearer, body: undefined }]);
  });

  it('consent POSTs the request', async () => {
    const request = golden('voice-profiles/consent-request.json') as ConsentRequest;
    const { api, calls } = apiWith(() => ({ status: 200, body: { consentId } }));
    expect(await api.consent(request)).toEqual({ consentId });
    expect(calls).toEqual([
      {
        url: `${base}/consent`,
        method: 'POST',
        headers: { ...bearer, 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      },
    ]);
  });

  it('chunk POSTs the raw file with its mime, consentId and step', async () => {
    const { api, calls } = apiWith(() => ({
      status: 200,
      body: golden('voice-profiles/chunk-result-accepted.json'),
    }));
    await api.chunk(consentId, 2, 'file:///part2.m4a', 'audio/mp4');
    expect(calls).toEqual([
      {
        url: `${base}/chunks?consentId=${consentId}&step=2`,
        method: 'POST',
        headers: { ...bearer, 'Content-Type': 'audio/mp4' },
        body: 'file:///part2.m4a',
      },
    ]);
  });

  it('create POSTs the consentId', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: page }));
    await api.create(consentId);
    expect(calls).toEqual([
      {
        url: base,
        method: 'POST',
        headers: { ...bearer, 'Content-Type': 'application/json' },
        body: JSON.stringify({ consentId }),
      },
    ]);
  });

  it('test POSTs the raw file', async () => {
    const { api, calls } = apiWith(() => ({
      status: 200,
      body: golden('voice-profiles/test-result.json'),
    }));
    await api.test('file:///test.m4a', 'audio/mp4');
    expect(calls).toEqual([
      {
        url: `${base}/test`,
        method: 'POST',
        headers: { ...bearer, 'Content-Type': 'audio/mp4' },
        body: 'file:///test.m4a',
      },
    ]);
  });

  it('remove DELETEs /api/voice-profile', async () => {
    const { api, calls } = apiWith(() => ({
      status: 200,
      body: golden('voice-profiles/voice-profile-page-none.json'),
    }));
    await api.remove();
    expect(calls).toEqual([{ url: base, method: 'DELETE', headers: bearer, body: undefined }]);
  });

  it('remove can take the names off too', async () => {
    const { api, calls } = apiWith(() => ({
      status: 200,
      body: golden('voice-profiles/voice-profile-page-none.json'),
    }));
    await api.remove(true);
    expect(calls).toEqual([
      { url: `${base}?removeNames=true`, method: 'DELETE', headers: bearer, body: undefined },
    ]);
  });

  it('signShared POSTs the shared consent and reads the page', async () => {
    const request = golden('voice-profiles/shared-consent-request.json') as SharedConsentRequest;
    const reply = golden('voice-profiles/voice-profile-page-ready-shared-everyone.json');
    const { api, calls } = apiWith(() => ({ status: 200, body: reply }));
    const read = await api.signShared(request);
    expect(calls).toEqual([
      {
        url: `${base}/shared-consent`,
        method: 'POST',
        headers: { ...bearer, 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      },
    ]);
    expect(read.shared?.state).toBe('everyone');
    expect(read.shared?.named?.recordings).toHaveLength(3);
  });

  it('ownOnly POSTs whether to remove the names', async () => {
    const request = golden('voice-profiles/own-only-request.json') as { removeNames: boolean };
    const { api, calls } = apiWith(() => ({
      status: 200,
      body: golden('voice-profiles/voice-profile-page-ready-shared-own.json'),
    }));
    expect((await api.ownOnly(request.removeNames)).shared?.state).toBe('own');
    expect(calls).toEqual([
      {
        url: `${base}/own-only`,
        method: 'POST',
        headers: { ...bearer, 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      },
    ]);
  });

  it('a 409 shared_matching_off is read by voiceErrorCode', async () => {
    const { api } = apiWith(() => ({
      status: 409,
      body: golden('voice-profiles/error-shared-matching-off.json'),
    }));
    const failure = await api.signShared({} as never).catch((e: unknown) => e);
    expect(voiceErrorCode(failure)).toBe('shared_matching_off');
  });

  it('a page from a server without shared matching reads with shared null', async () => {
    const older = golden('voice-profiles/voice-profile-page-ready.json') as { shared?: unknown };
    delete older.shared;
    const { api } = apiWith(() => ({ status: 200, body: older }));
    expect((await api.page()).shared).toBeNull();
  });

  it('phoneProfile sends have only when it holds a version', async () => {
    const { api, calls } = apiWith(() => ({
      status: 200,
      body: golden('voice-profiles/phone-voice-profile-ready.json'),
    }));
    await api.phoneProfile(null);
    await api.phoneProfile('9b2f 4c');
    expect(calls.map((c) => c.url)).toEqual([`${base}/phone`, `${base}/phone?have=9b2f%204c`]);
  });

  it('a 409 voice_profiles_off is an ApiFailure that voiceErrorCode reads', async () => {
    const { api } = apiWith(() => ({
      status: 409,
      body: golden('voice-profiles/error-voice-profiles-off.json'),
    }));
    const error = await api.create(consentId).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiFailure);
    expect(voiceErrorCode(error)).toBe('voice_profiles_off');
    const uploadError = await api.test('file:///a.m4a', 'audio/mp4').catch((e: unknown) => e);
    expect(voiceErrorCode(uploadError)).toBe('voice_profiles_off');
  });

  it('a 400 consent_incomplete is an ApiFailure that voiceErrorCode reads', async () => {
    const { api } = apiWith(() => ({ status: 400, body: { error: 'consent_incomplete' } }));
    const error = await api.create(consentId).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiFailure);
    expect(voiceErrorCode(error)).toBe('consent_incomplete');
  });

  it('a thrown fetch or upload is offline', async () => {
    const { api } = apiWith(() => new TypeError('Network request failed'));
    for (const attempt of [
      () => api.page(),
      () => api.chunk(consentId, 1, 'file:///a.m4a', 'audio/mp4'),
      () => api.test('file:///a.m4a', 'audio/mp4'),
    ]) {
      const error = await attempt().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiFailure);
      expect((error as ApiFailure).kind).toBe('offline');
    }
  });

  it('signed out is unauthorized and sends nothing', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: page }), createFakeSessionStore());
    for (const attempt of [
      () => api.page(),
      () => api.phoneProfile(null),
      () => api.chunk(consentId, 1, 'file:///a.m4a', 'audio/mp4'),
    ]) {
      const error = await attempt().catch((e: unknown) => e);
      expect((error as ApiFailure).kind).toBe('unauthorized');
    }
    expect(calls).toEqual([]);
  });

  it("each response parses to its V2 golden's shape", async () => {
    const cases: [string, (api: ReturnType<typeof apiWith>['api']) => Promise<unknown>][] = [
      ['voice-profile-page-ready.json', (api) => api.page()],
      [
        'consent-response.json',
        (api) => api.consent(golden('voice-profiles/consent-request.json') as never),
      ],
      [
        'chunk-result-rejected.json',
        (api) => api.chunk(consentId, 1, 'file:///a.m4a', 'audio/mp4'),
      ],
      ['voice-profile-page-needs-remake.json', (api) => api.create(consentId)],
      ['test-result.json', (api) => api.test('file:///a.m4a', 'audio/mp4')],
      ['voice-profile-page-none.json', (api) => api.remove()],
      ['voice-profile-page-ready-shared-own.json', (api) => api.ownOnly(false)],
      ['voice-profile-page-ready-shared-everyone.json', (api) => api.page()],
      ['voice-profile-page-ready-shared-paused.json', (api) => api.page()],
      ['voice-profile-page-none-shared.json', (api) => api.page()],
      ['phone-voice-profile-ready.json', (api) => api.phoneProfile(null)],
      ['phone-voice-profile-none.json', (api) => api.phoneProfile('x')],
    ];
    for (const [file, call] of cases) {
      const expected = golden(`voice-profiles/${file}`);
      const { api } = apiWith(() => ({ status: 200, body: expected }));
      expect(shapeDiff(await call(api), expected), file).toEqual([]);
    }
  });

  it('entra session sends Entra bearer and device key', async () => {
    const { sessionStore, authHeaders } = createEntraAuthHeaders(entraSession(), {
      access: { accessToken: 'entra-access', expiresAt: 9_999_999_999 },
    });
    const { api, calls } = apiWith(
      () => ({ status: 200, body: golden('voice-profiles/voice-profile-page-none.json') }),
      sessionStore,
      authHeaders,
    );
    await api.page();
    expect(calls[0].headers).toMatchObject({
      Authorization: 'Bearer entra-access',
      [SCRIBEWORKS_KEY_HEADER]: 'swd_secret',
    });
  });

  it('entra session sends Entra bearer on file upload', async () => {
    const { sessionStore, authHeaders } = createEntraAuthHeaders(entraSession(), {
      access: { accessToken: 'entra-access', expiresAt: 9_999_999_999 },
    });
    const { api, calls } = apiWith(
      () => ({ status: 200, body: golden('voice-profiles/chunk-result-accepted.json') }),
      sessionStore,
      authHeaders,
    );
    await api.test('file:///test.m4a', 'audio/mp4');
    expect(calls[0].headers).toMatchObject({
      Authorization: 'Bearer entra-access',
      [SCRIBEWORKS_KEY_HEADER]: 'swd_secret',
      'Content-Type': 'audio/mp4',
    });
  });
});
