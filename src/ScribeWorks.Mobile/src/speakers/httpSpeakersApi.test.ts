import { describe, expect, it } from 'vitest';
import { createAuthHeaderSource } from '../auth/createAuthHeaderSource';
import { createFakeAuthHeaderSource } from '../auth/fakeAuthHeaderSource';
import { SCRIBEWORKS_KEY_HEADER } from '../auth/requestHeaders';
import { createFakeEntraSignIn } from '../signIn/entra/fakeEntraSignIn';
import { createFakeEntraTokenStore } from '../signIn/entra/fakeEntraTokenStore';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { golden, shapeDiff } from '../upload/goldenShape';
import type { HttpPorts } from '../upload/httpRecordingsApi';
import { createHttpSpeakersApi } from './httpSpeakersApi';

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
    uploadFile: async () => ({ status: 200, body: '' }),
  };
  return {
    api: createHttpSpeakersApi(session, ports, createFakeAuthHeaderSource(session)),
    calls,
  };
}

const page = golden('speakers/recording-page-speakers.json') as {
  speakers: unknown;
  segments: unknown;
  audioUrl: string;
};

const kindOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (e: unknown) => (e instanceof ApiFailure ? `${e.kind}:${e.status}` : 'other'),
  );

describe('httpSpeakersApi', () => {
  it('get reads the recording and returns the K6 shape', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: page }));

    const result = await api.get('r 1');

    expect(calls[0].url).toBe('https://scribe.example.com/api/app/recordings/r%201');
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe(
      'Bearer swd_secret',
    );
    expect(shapeDiff(result.speakers, page.speakers, '$.speakers')).toEqual([]);
    expect(shapeDiff(result.segments, page.segments, '$.segments')).toEqual([]);
    expect(result.audioUrl).toBe(
      `https://scribe.example.com${page.audioUrl.replace('/api/', '/api/app/')}`,
    );
    expect(Object.keys(result).sort()).toEqual(['audioUrl', 'segments', 'speakers']);
  });

  it('speakers calls and speaker audio are under /api/app/', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: page }));
    const result = await api.get('r1');
    expect(calls[0].url).toContain('/api/app/recordings/');
    expect(result.audioUrl).toContain('https://scribe.example.com/api/app/recordings/');
  });

  it('get gives a null audioUrl when the server has no audio', async () => {
    const { api } = apiWith(() => ({ status: 200, body: { ...page, audioUrl: null } }));

    expect((await api.get('r1')).audioUrl).toBeNull();
  });

  it('name sends the golden name-request and returns the view after', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: page }));
    const request = golden('speakers/name-request.json') as { name: string };

    const result = await api.name('r1', 's1', request.name);

    expect(calls[0].url).toBe('https://scribe.example.com/api/app/recordings/r1/speakers/s1');
    expect(calls[0].init?.method).toBe('PATCH');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual(request);
    expect(result.speakers.state).toBe('done');
  });

  it('name sends null to clear a name', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: page }));

    await api.name('r1', 's1', null);

    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ name: null });
  });

  it('identify posts the golden request and reads the view', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: page }));
    const request = golden('speakers/identify-request.json') as {
      keepFixes: boolean;
      expectedSpeakers: number | null;
    };

    const result = await api.identify('r1', request);

    expect(calls[0].url).toBe('https://scribe.example.com/api/app/recordings/r1/speakers/identify');
    expect(calls[0].init?.method).toBe('POST');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual(request);
    expect(result.speakers.state).toBe('done');
  });

  it('identify sends null expectedSpeakers for Auto and rejects a 409 with an ApiFailure', async () => {
    const ok = apiWith(() => ({ status: 200, body: page }));
    await ok.api.identify('r1', { keepFixes: false, expectedSpeakers: null });
    expect(JSON.parse(String(ok.calls[0].init?.body))).toEqual({
      keepFixes: false,
      expectedSpeakers: null,
    });
    const conflict = apiWith(() => ({ status: 409, body: { error: 'busy' } }));
    expect(
      await kindOf(conflict.api.identify('r1', { keepFixes: true, expectedSpeakers: 3 })),
    ).toBe('client:409');
  });

  it('names reads speaker-names.json', async () => {
    const names = golden('speakers/speaker-names.json') as { names: unknown[] };
    const { api, calls } = apiWith(() => ({ status: 200, body: names }));

    expect(await api.names('Le n')).toEqual(names.names);
    expect(calls[0].url).toBe('https://scribe.example.com/api/app/speaker-names?q=Le%20n');
  });

  it('maps failures to ApiFailure kinds', async () => {
    const cases: [Parameters<typeof apiWith>[0], string][] = [
      [() => new TypeError('Network request failed'), 'offline:undefined'],
      [() => ({ status: 401 }), 'unauthorized:401'],
      [() => ({ status: 403, body: { error: 'pending_approval' } }), 'pending:403'],
      [() => ({ status: 403, body: { error: 'rejected' } }), 'rejected:403'],
      [() => ({ status: 404, body: { error: 'not_found' } }), 'client:404'],
      [() => ({ status: 400, body: { error: 'invalid_request' } }), 'client:400'],
      [() => ({ status: 409, body: { error: 'speakers_busy' } }), 'client:409'],
      [() => ({ status: 503 }), 'server:503'],
    ];
    for (const [answer, expected] of cases) {
      const { api } = apiWith(answer);
      expect(await kindOf(api.get('r1'))).toBe(expected);
      expect(await kindOf(api.name('r1', 's1', 'A'))).toBe(expected);
      expect(await kindOf(api.names('a'))).toBe(expected);
    }
  });

  it('signed out is unauthorized without calling the server', async () => {
    const { api, calls } = apiWith(() => ({ status: 200, body: page }));
    const out = createFakeSessionStore(null);
    const signedOut = createHttpSpeakersApi(
      out,
      {
        fetch: async () => {
          throw new Error('called');
        },
        uploadFile: async () => ({ status: 200, body: '' }),
      },
      createFakeAuthHeaderSource(out),
    );

    expect(await kindOf(signedOut.get('r1'))).toBe('unauthorized:undefined');
    expect(calls).toEqual([]);
    void api;
  });

  it('entra session sends Entra bearer and device key', async () => {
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
        return new Response(JSON.stringify(page), { status: 200 });
      },
      uploadFile: async () => ({ status: 200, body: '' }),
    };
    await createHttpSpeakersApi(entraSession, ports, authHeaders).get('r1');
    expect(calls[0].init?.headers).toMatchObject({
      Authorization: 'Bearer entra-access',
      [SCRIBEWORKS_KEY_HEADER]: 'swd_secret',
    });
  });
});

describe('speakers values this build does not know', () => {
  it('every closed value is read as unknown', async () => {
    const page = golden('speakers/recording-page-speakers-matched.json') as {
      speakers: { state: string; source: string | null; rows: { match: string | null }[] };
    };
    page.speakers.state = 'a_new_state';
    page.speakers.source = 'a_new_source';
    page.speakers.rows[1].match = 'a_new_match';
    const { api } = apiWith(() => ({ status: 200, body: page }));
    const read = await api.get('rec-1');
    expect(read.speakers.state).toBe('unknown');
    expect(read.speakers.source).toBe('unknown');
    expect(read.speakers.rows[1].match).toBe('unknown');
  });
});

describe('speakers with a colleague match', () => {
  const read = async (
    file: string,
    edit: (page: { speakers: Record<string, unknown> }) => void = () => {},
  ) => {
    const page = golden(file) as { speakers: Record<string, unknown> };
    edit(page);
    const { api } = apiWith(() => ({ status: 200, body: page }));
    return (await api.get('rec-1')).speakers;
  };

  it('reads the tip, the note and who the Not button is for', async () => {
    const owner = await read('speakers/recording-page-speakers-shared-owner.json');
    expect(owner.matchNote).toContain('colleagues who signed');
    expect(owner.rows.map((row) => row.unmatch)).toEqual([null, 'own', null, 'them']);
    expect(owner.rows[3].unmatchLabel).toBe('Not Lena Fischer');
    expect(owner.rows[3].matchTip).toBe("Recognised from Lena's voice profile");
    const named = await read('speakers/recording-page-speakers-shared-named.json');
    expect(named.rows[3].unmatch).toBe('me');
  });

  it('a value this build does not know is unknown', async () => {
    const view = await read('speakers/recording-page-speakers-shared-owner.json', (page) => {
      (page.speakers.rows as { unmatch: string }[])[3].unmatch = 'a_new_unmatch';
    });
    expect(view.rows[3].unmatch).toBe('unknown');
  });

  it('a server without shared matching sends none of it and the view has nulls', async () => {
    const view = await read('speakers/recording-page-speakers-matched.json', (page) => {
      delete page.speakers.matchNote;
      for (const row of page.speakers.rows as Record<string, unknown>[]) {
        delete row.matchTip;
        delete row.unmatch;
        delete row.unmatchLabel;
      }
    });
    expect(view.matchNote).toBeNull();
    for (const row of view.rows) {
      expect([row.matchTip, row.unmatch, row.unmatchLabel]).toEqual([null, null, null]);
    }
  });
});
