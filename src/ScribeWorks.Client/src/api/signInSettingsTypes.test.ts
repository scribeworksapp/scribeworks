import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import { checkSignIn, getSignInSettings } from './signInSettings';
import type { SignInCheck, SignInSettings } from './signInSettingsTypes';

describe('signInSettingsTypes', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('matches golden', async () => {
    const settings: SignInSettings = {
      mode: 'proxy_token',
      modes: [{ id: 'google', label: 'Google', detail: 'Off.', inUse: false }],
      google: null,
      proxy: {
        name: 'Acme sign-in',
        rows: [{ label: 'Issuer', value: 'https://login.acme.example', setting: 'X' }],
        newPeople: 'Approved on first visit',
      },
      firstAdmin: { email: 'joel@acme.example', label: 'joel@acme.example (done)' },
      passThrough: [{ path: '/api/app/', why: 'The phone' }],
    };
    expectMatchesGolden('identity/sign-in-settings.json', settings);

    const check: SignInCheck = {
      cameFrom: '10.0.4.12 · a trusted proxy',
      cameFromTrusted: true,
      checks: [{ name: 'peer', label: 'Came from', outcome: 'failed', detail: 'x' }],
      problem: { title: 'T', advice: 'A' },
      signedInBy: 'Your proxy sign-in',
    };
    expectMatchesGolden('identity/sign-in-check.json', check);

    restore = stubContract({
      'GET /api/admin/sign-in': 'identity/sign-in-settings.json',
      'GET /api/admin/sign-in/check': 'identity/sign-in-check.json',
    });
    expect((await getSignInSettings()).mode).toBe('proxy_token');
    expect((await checkSignIn()).problem?.title).toContain('email header');
  });
});
