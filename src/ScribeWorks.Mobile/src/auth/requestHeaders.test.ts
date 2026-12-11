import { describe, expect, it } from 'vitest';
import type { Session } from '../core/session/SessionStore';
import { exchangeHeaders, requestHeaders } from './requestHeaders';

const base: Session = {
  serverUrl: 'https://scribe.example',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'Sam',
    email: 'sam@example.com',
    photoUrl: null,
    state: 'approved',
    isAdmin: false,
  },
};

describe('requestHeaders', () => {
  it('uses the device bearer when the session has no Entra settings', () => {
    expect(requestHeaders(base, null)).toEqual({ Authorization: 'Bearer swd_secret' });
    expect(requestHeaders(base, 'entra-access')).toEqual({ Authorization: 'Bearer swd_secret' });
  });

  it('splits Entra and device key when Entra settings and a token are present', () => {
    const session = {
      ...base,
      entra: {
        tenant: 't',
        clientId: 'c',
        scope: 'https://scope.example/user_impersonation',
      },
    };
    expect(requestHeaders(session, 'entra-access')).toEqual({
      Authorization: 'Bearer entra-access',
      'X-ScribeWorks-Key': 'swd_secret',
    });
  });

  it('sends only the device key when Entra settings exist but there is no access token yet', () => {
    const session = {
      ...base,
      entra: { tenant: 't', clientId: 'c', scope: 's' },
    };
    expect(requestHeaders(session, null)).toEqual({ 'X-ScribeWorks-Key': 'swd_secret' });
  });
});

describe('exchangeHeaders', () => {
  it('carries only Authorization for the anonymous exchange', () => {
    expect(exchangeHeaders('entra-token')).toEqual({ Authorization: 'Bearer entra-token' });
  });
});
