import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  base64Url,
  challengeFor,
  deviceNameFrom,
  httpRefused,
  probeServer,
  SERVER_PROBE_TIMEOUT_MS,
  newState,
  newVerifier,
  normaliseOrigin,
  parseRedirect,
  signInUrl,
} from './handoff';
import { fakeAppProxy } from '../testing/fakeAppProxy';
import { golden } from '../upload/goldenShape';

function redirectContextFromGolden(path: string) {
  const { openAppUrl } = golden(path) as { openAppUrl: string };
  const parsed = new URL(openAppUrl);
  return {
    url: openAppUrl,
    state: parsed.searchParams.get('state') ?? '',
    origin: decodeURIComponent(parsed.searchParams.get('iss') ?? ''),
  };
}

// RFC 7636 Appendix B.
const rfcVerifierBytes = Uint8Array.from([
  116, 24, 223, 180, 151, 153, 224, 37, 79, 250, 96, 125, 216, 173, 187, 186, 22, 212, 37, 77, 105,
  214, 191, 240, 91, 88, 5, 88, 83, 132, 141, 121,
]);
const rfcVerifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const rfcChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

const sha256Base64 = async (data: string) => createHash('sha256').update(data).digest('base64');
const counting = (count: number) => Uint8Array.from({ length: count }, (_, i) => (i * 37) & 255);

const origin = 'https://scribe.example';
const state = 'state-0123456789abcdef';
const redirect = (query: Record<string, string>) =>
  `scribeworks://signed-in?${new URLSearchParams(query).toString()}`;

describe('handoff', () => {
  it('challenge is S256 of verifier', async () => {
    expect(base64Url(rfcVerifierBytes)).toBe(rfcVerifier);
    expect(await challengeFor(rfcVerifier, sha256Base64)).toBe(rfcChallenge);
  });

  it('makes a 43-character verifier and a state the server accepts', () => {
    expect(newVerifier(counting)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newState(counting)).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
  });

  it('opens the confirm page on the typed origin with challenge, state and device', () => {
    const url = new URL(
      signInUrl(origin, { challenge: rfcChallenge, state, deviceName: "Sam's phone" }),
    );

    expect(url.origin + url.pathname).toBe(`${origin}/device-sign-in`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      challenge: rfcChallenge,
      state,
      device: "Sam's phone",
    });
  });

  it('names the device from expo-device, trimmed to 80 characters', () => {
    expect(deviceNameFrom({ deviceName: '  Sam  ', modelName: 'Pixel' })).toBe('Sam');
    expect(deviceNameFrom({ deviceName: ' ', modelName: 'Pixel 9' })).toBe('Pixel 9');
    expect(deviceNameFrom({ deviceName: null, modelName: null })).toBe('Phone');
    expect(deviceNameFrom({ deviceName: 'x'.repeat(100) })).toHaveLength(80);
  });

  it('accepts a redirect with the right state and iss', () => {
    expect(
      parseRedirect(redirect({ code: 'c0de', state, iss: origin }), { state, origin }),
    ).toEqual({ kind: 'code', code: 'c0de' });
  });

  it('rejects mismatched state or iss', () => {
    expect(
      parseRedirect(redirect({ code: 'c0de', state: 'another-state-0000', iss: origin }), {
        state,
        origin,
      }),
    ).toEqual({ kind: 'foreign' });
    expect(parseRedirect(redirect({ code: 'c0de', iss: origin }), { state, origin })).toEqual({
      kind: 'foreign',
    });
    expect(
      parseRedirect(redirect({ code: 'c0de', state, iss: 'https://evil.example' }), {
        state,
        origin,
      }),
    ).toEqual({ kind: 'foreign' });
    expect(parseRedirect(redirect({ code: 'c0de', state }), { state, origin })).toEqual({
      kind: 'foreign',
    });
    expect(
      parseRedirect(`scribeworks://other?code=c0de&state=${state}&iss=${origin}`, {
        state,
        origin,
      }),
    ).toEqual({ kind: 'foreign' });
  });

  it('normalises origins before comparing', () => {
    expect(normaliseOrigin('HTTPS://Scribe.Example:443/')).toBe(origin);
    expect(normaliseOrigin('scribe.example')).toBe(origin);
    expect(normaliseOrigin(' http://10.0.2.2:5029/path ')).toBe('http://10.0.2.2:5029');
    expect(normaliseOrigin('ftp://scribe.example')).toBeNull();
    expect(normaliseOrigin('')).toBeNull();
    expect(
      parseRedirect(redirect({ code: 'c0de', state, iss: 'https://SCRIBE.example:443/' }), {
        state,
        origin: 'https://scribe.example/',
      }),
    ).toEqual({ kind: 'code', code: 'c0de' });
  });

  it('allows plain http only to local hosts', () => {
    for (const host of [
      'localhost:5029',
      '127.0.0.1',
      '10.0.2.2:5029',
      '192.168.1.20',
      'mac.local',
    ]) {
      expect(normaliseOrigin(`http://${host}`)).toBe(`http://${host}`);
      expect(httpRefused(`http://${host}`)).toBe(false);
    }
  });

  it('rejects plain http to a public host', () => {
    for (const address of [
      'http://example.com',
      'http://8.8.8.8',
      'http://172.32.0.1',
      'http://localhost.example.com',
    ]) {
      expect(normaliseOrigin(address)).toBeNull();
      expect(httpRefused(address)).toBe(true);
    }
    expect(normaliseOrigin('https://example.com')).toBe('https://example.com');
    expect(httpRefused('https://example.com')).toBe(false);
  });

  it('reads error=cancelled and a missing code', () => {
    expect(
      parseRedirect(redirect({ error: 'cancelled', state, iss: origin }), { state, origin }),
    ).toEqual({ kind: 'cancelled' });
    expect(parseRedirect(redirect({ state, iss: origin }), { state, origin })).toEqual({
      kind: 'incomplete',
    });
  });

  it('never accepts a reply with the wrong issuer or state, so the verifier has no code to go with', () => {
    expect(
      parseRedirect(redirect({ code: 'c', state, iss: 'https://evil.example' }), { state, origin }),
    ).toEqual({ kind: 'foreign' });
    expect(
      parseRedirect(redirect({ code: 'c', state: 'other', iss: origin }), { state, origin }),
    ).toEqual({
      kind: 'foreign',
    });
    expect(parseRedirect(redirect({ code: 'c', state }), { state, origin })).toEqual({
      kind: 'foreign',
    });
  });

  it('server probe reads /api/app/auth/options and accepts a proxy server', async () => {
    const proxy = JSON.stringify(golden('identity/auth-options-proxy.json'));
    const fetcher = vi.fn().mockResolvedValue(new Response(proxy, { status: 200 }));
    expect(await probeServer(fetcher as unknown as typeof fetch, 'https://scribe.example')).toEqual(
      { kind: 'scribeworks' },
    );
    expect(fetcher.mock.calls[0][0]).toBe('https://scribe.example/api/app/auth/options');
  });

  it('probeServer sends it', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{"google":true}', { status: 200 }));
    await probeServer(fetcher as unknown as typeof fetch, 'https://scribe.example', {
      'X-App-Version': '0.0.52',
    });
    expect(fetcher.mock.calls[0][1]).toMatchObject({ headers: { 'X-App-Version': '0.0.52' } });
  });

  it('classifies a server by its auth options', async () => {
    const answer = (body: string, status = 200) =>
      vi.fn().mockResolvedValue(new Response(body, { status })) as unknown as typeof fetch;
    expect(await probeServer(answer('{"google":true}'), origin)).toEqual({ kind: 'scribeworks' });
    expect(await probeServer(answer('{"google":false}'), origin)).toEqual({ kind: 'scribeworks' });
    expect(await probeServer(answer('<html></html>'), origin)).toEqual({ kind: 'not-scribeworks' });
    expect(await probeServer(answer('{"other":1}'), origin)).toEqual({ kind: 'not-scribeworks' });
    expect(await probeServer(answer('{"google":true}', 404), origin)).toEqual({
      kind: 'not-scribeworks',
    });
    const down = vi.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
    expect(await probeServer(down, origin)).toEqual({ kind: 'not-scribeworks' });
  });

  it('recognises Entra App Proxy from the post-redirect URL', async () => {
    const inner = vi.fn().mockResolvedValue(new Response('{"google":true}', { status: 200 }));
    const fetcher = fakeAppProxy({ token: 'entra-token', inner: inner as unknown as typeof fetch });
    expect(await probeServer(fetcher, origin)).toEqual({
      kind: 'entra-app-proxy',
      tenant: '11111111-2222-3333-4444-555555555555',
    });
    expect(inner).not.toHaveBeenCalled();
    await fetcher('https://x', { headers: { Authorization: 'Bearer entra-token' } });
    expect(inner).toHaveBeenCalled();
  });

  it('parseRedirect reads code from the plain golden URL without entra', () => {
    const { url, state, origin } = redirectContextFromGolden('device-sign-in/code-response.json');
    expect(parseRedirect(url, { state, origin })).toEqual({
      kind: 'code',
      code: 'Qm1x9v2LkT0aRz5nYwHc3dEoPuJ7sXgA',
    });
    expect(parseRedirect(url, { state, origin })).not.toHaveProperty('entra');
  });

  it('parseRedirect reads Entra settings from the golden URL', () => {
    const { url, state, origin } = redirectContextFromGolden(
      'device-sign-in/code-response-entra.json',
    );
    expect(parseRedirect(url, { state, origin })).toEqual({
      kind: 'code',
      code: 'Qm1x9v2LkT0aRz5nYwHc3dEoPuJ7sXgA',
      entra: {
        tenant: '11111111-2222-3333-4444-555555555555',
        clientId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        scope: 'https://scribe.example.com/user_impersonation',
      },
    });
  });

  it('parseRedirect omits entra when only two of the three values are present', () => {
    expect(
      parseRedirect(
        redirect({
          code: 'c0de',
          state,
          iss: origin,
          entra_tenant: 't',
          entra_client: 'c',
        }),
        { state, origin },
      ),
    ).toEqual({ kind: 'code', code: 'c0de' });
  });

  it('treats a cancel with the wrong state or issuer as foreign, not a quiet cancel (S11)', () => {
    expect(
      parseRedirect(redirect({ error: 'cancelled', state: 'other', iss: origin }), {
        state,
        origin,
      }),
    ).toEqual({ kind: 'foreign' });
    expect(
      parseRedirect(redirect({ error: 'cancelled', state, iss: 'https://evil.example' }), {
        state,
        origin,
      }),
    ).toEqual({ kind: 'foreign' });
    expect(parseRedirect(redirect({ error: 'cancelled', state }), { state, origin })).toEqual({
      kind: 'foreign',
    });
  });

  it("reads the web Cancel's exact redirect as a quiet cancel", () => {
    const url = `scribeworks://signed-in?error=cancelled&state=${state}&iss=${origin}`;

    expect(parseRedirect(url, { state, origin })).toEqual({ kind: 'cancelled' });
  });

  it('gives up on a server that never answers', async () => {
    vi.useFakeTimers();
    try {
      const hang = vi.fn(() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;
      const result = probeServer(hang, origin);
      await vi.advanceTimersByTimeAsync(SERVER_PROBE_TIMEOUT_MS);

      expect(await result).toEqual({ kind: 'not-scribeworks' });
    } finally {
      vi.useRealTimers();
    }
  });
});
