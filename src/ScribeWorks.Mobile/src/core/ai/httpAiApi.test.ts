import { describe, expect, it } from 'vitest';
import { createAuthHeaderSource } from '../../auth/createAuthHeaderSource';
import { SCRIBEWORKS_KEY_HEADER } from '../../auth/requestHeaders';
import { createFakeSessionStore } from '../session/fakeSessionStore';
import { golden } from '../../upload/goldenShape';
import type { HttpPorts } from '../../upload/httpRecordingsApi';
import { createFakeEntraSignIn } from '../../signIn/entra/fakeEntraSignIn';
import { createFakeEntraTokenStore } from '../../signIn/entra/fakeEntraTokenStore';
import { createHttpAiApi } from './httpAiApi';

describe('httpAiApi', () => {
  it('entra session sends Entra bearer and device key', async () => {
    const session = createFakeSessionStore({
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
      session,
      createFakeEntraTokenStore({
        refreshToken: 'refresh',
        access: { accessToken: 'entra-access', expiresAt: 9_999_999_999 },
      }),
      createFakeEntraSignIn(),
      () => 0,
    );
    const calls: { headers?: HeadersInit }[] = [];
    const ports: HttpPorts = {
      fetch: async (_url, init) => {
        calls.push({ headers: init?.headers });
        return new Response(JSON.stringify(golden('ai/settings-member.json')), { status: 200 });
      },
      uploadFile: async () => ({ status: 200, body: '' }),
    };
    await createHttpAiApi(session, ports, authHeaders).getAiSettings();
    expect(calls[0].headers).toMatchObject({
      Authorization: 'Bearer entra-access',
      [SCRIBEWORKS_KEY_HEADER]: 'swd_secret',
    });
  });
});
