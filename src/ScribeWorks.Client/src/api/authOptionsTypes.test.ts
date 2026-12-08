import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import { getAuthOptions } from './authOptions';
import type { AuthOptions } from './authOptionsTypes';

describe('authOptionsTypes', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('matches golden', async () => {
    const sample: AuthOptions = {
      google: true,
      signupMode: 'approval',
      allowedDomains: [],
      mode: 'google',
      proxy: null,
      password: false,
    };
    expectMatchesGolden('identity/auth-options.json', sample);

    restore = stubContract({ 'GET /api/auth/options': 'identity/auth-options.json' });
    expect(await getAuthOptions()).toEqual({
      google: true,
      signupMode: 'approval',
      allowedDomains: ['acme.example'],
      mode: 'google',
      proxy: null,
      password: false,
    });
  });

  it('matches golden (proxy)', async () => {
    const sample: AuthOptions = {
      google: false,
      signupMode: 'approval',
      allowedDomains: [],
      mode: 'proxy',
      proxy: {
        name: 'Acme sign-in',
        signOutUrl: 'https://login.acme.example/logout',
        refused: null,
      },
      password: false,
    };
    expectMatchesGolden('identity/auth-options-proxy.json', sample);

    restore = stubContract({ 'GET /api/auth/options': 'identity/auth-options-proxy.json' });
    expect(await getAuthOptions()).toEqual(sample);
  });
});
