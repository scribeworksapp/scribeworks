import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createFakeAuthHeaderSource } from '../../auth/fakeAuthHeaderSource';
import { golden, shapeDiff } from '../../upload/goldenShape';
import type { HttpPorts } from '../../upload/httpRecordingsApi';
import { createFakeSessionStore } from '../session/fakeSessionStore';
import { ApiFailure } from '../upload/RecordingsApi';
import { AdminSetupError } from './AdminSetupApi';
import { adminErrorFor, createFakeAdminSetupApi, type AdminErrorCode } from './fakeAdminSetupApi';
import { createHttpAdminSetupApi } from './httpAdminSetupApi';

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com/',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: golden('identity/me.json') as never,
});

function httpWith(answer: () => { status: number; body?: unknown } | Error) {
  const requests: { url: string; method?: string; body?: unknown }[] = [];
  const ports: Pick<HttpPorts, 'fetch'> = {
    fetch: async (url, init) => {
      requests.push({
        url: String(url),
        method: init?.method,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      const a = answer();
      if (a instanceof Error) throw a;
      return new Response(a.body === undefined ? '' : JSON.stringify(a.body), { status: a.status });
    },
  };
  return {
    api: createHttpAdminSetupApi(session, ports, createFakeAuthHeaderSource(session)),
    requests,
  };
}

const errorFiles = readdirSync(resolve(__dirname, '../../../../contracts/setup'))
  .filter((f) => f.startsWith('error-'))
  .map((f) => f.replace(/^error-|\.json$/g, '') as AdminErrorCode);

describe('AdminFakeMatchesTheGoldenFiles', () => {
  it('setup, signUp and quickAiSetup have the golden shapes', async () => {
    const fake = createFakeAdminSetupApi();
    expect(shapeDiff(await fake.setup(), golden('setup/admin-setup.json'))).toEqual([]);
    expect(shapeDiff(await fake.signUp(), golden('identity/sign-up-settings.json'))).toEqual([]);
    expect(
      shapeDiff(
        await fake.setSignUp(golden('identity/sign-up-settings-request.json') as never),
        golden('identity/sign-up-settings.json'),
      ),
    ).toEqual([]);
    expect(
      shapeDiff(
        await fake.quickAiSetup(golden('ai/quick-setup-request.json') as never),
        golden('ai/quick-setup.json'),
      ),
    ).toEqual([]);
  });

  it('the hidden golden has the same shape as the shown one', () => {
    expect(
      shapeDiff(golden('setup/admin-setup-hidden.json'), golden('setup/admin-setup.json')),
    ).toEqual([]);
  });

  it('the fake can fail with every code that has a golden file', () => {
    expect(errorFiles.length).toBe(8);
    for (const code of errorFiles) expect(() => adminErrorFor(code)).not.toThrow();
  });
});

describe('AdminErrorsCarryStatusCodeAndField', () => {
  it.each(errorFiles)('%s: fake and client agree with the golden file', async (code) => {
    const body = golden(`setup/error-${code}.json`) as { error: string; field?: string };
    const fromFake = adminErrorFor(code);
    expect(fromFake.code).toBe(body.error);
    expect(fromFake.field).toBe(body.field ?? null);

    const { api } = httpWith(() => ({ status: fromFake.status, body }));
    const error = await api
      .quickAiSetup(golden('ai/quick-setup-request.json') as never)
      .catch((e) => e);
    expect(error).toBeInstanceOf(AdminSetupError);
    expect(error).toMatchObject({ status: fromFake.status, code, field: body.field ?? null });
  });

  it('other failures are ApiFailure', async () => {
    const { api } = httpWith(() => ({ status: 403, body: {} }));
    await expect(api.setup()).rejects.toBeInstanceOf(ApiFailure);
    const offline = httpWith(() => new Error('down'));
    await expect(offline.api.setup()).rejects.toMatchObject({ kind: 'offline' });
  });
});

describe('http admin setup api', () => {
  it('calls the three admin routes under /api/app', async () => {
    const { api, requests } = httpWith(() => ({
      status: 200,
      body: golden('identity/sign-up-settings.json'),
    }));
    await api.signUp();
    await api.setSignUp(golden('identity/sign-up-settings-request.json') as never);
    expect(requests.map((r) => [r.method, r.url])).toEqual([
      ['GET', 'https://scribe.example.com/api/app/admin/sign-up'],
      ['PUT', 'https://scribe.example.com/api/app/admin/sign-up'],
    ]);
    expect(requests[1].body).toEqual(golden('identity/sign-up-settings-request.json'));
    const quick = httpWith(() => ({ status: 200, body: golden('ai/quick-setup.json') }));
    await quick.api.quickAiSetup(golden('ai/quick-setup-request.json') as never);
    expect(quick.requests[0]).toMatchObject({
      method: 'POST',
      url: 'https://scribe.example.com/api/app/settings/ai/quick-setup',
    });
    const setup = httpWith(() => ({ status: 200, body: golden('setup/admin-setup.json') }));
    expect(shapeDiff(await setup.api.setup(), golden('setup/admin-setup.json'))).toEqual([]);
    expect(setup.requests[0].url).toBe('https://scribe.example.com/api/app/admin/setup');
  });
});
