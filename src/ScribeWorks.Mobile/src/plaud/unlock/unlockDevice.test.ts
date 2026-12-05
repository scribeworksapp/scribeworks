import { cbc } from '@noble/ciphers/aes.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { base64urlDecode } from './plaudFernet';
import { createFakePlaudKeyStore } from './fakePlaudKeyStore';
import { createPlaudKeyStore } from './plaudKeyStore';
import {
  PlaudBadLoginError,
  PlaudNetworkError,
  PlaudSerialNotOnAccountError,
  unlockDevice,
} from './unlockDevice';

const FERNET_KEY = base64urlDecode('8rRmMCskL3NaUiGr-UsmEEeI8NKH-ZfeGbpRGqSLpuI=');
const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

function fernet(plain: string): string {
  const iv = Uint8Array.from({ length: 16 }, (_, i) => i);
  const ct = cbc(FERNET_KEY.subarray(16), iv).encrypt(new TextEncoder().encode(plain));
  const body = new Uint8Array(25 + ct.length);
  body[0] = 0x80;
  body.set(iv, 9);
  body.set(ct, 25);
  const out = new Uint8Array(body.length + 32);
  out.set(body);
  out.set(hmac(sha256, FERNET_KEY.subarray(0, 16), body), body.length);
  return b64url(out);
}

const jwt = (claims: object) => `h.${b64url(new TextEncoder().encode(JSON.stringify(claims)))}.s`;
const SERIAL = '888888888888';
const PEM = '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n';
const creds = { email: 'me@example.com', password: 'hunter2' };

type Route = (url: string, init: RequestInit) => Response | Promise<Response>;
function stubPlaud(routes: Record<string, Route>) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const path = new URL(url).pathname;
    const route = routes[path];
    if (!route) throw new Error(`unstubbed ${path}`);
    return route(url, init);
  });
  return calls;
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const encrypted = (body: unknown) =>
  new Response(fernet(JSON.stringify(body)), { headers: { 'x-encrypt-response': '1' } });

const goodRoutes = (devices: { sn: string }[] = [{ sn: SERIAL }]): Record<string, Route> => ({
  '/auth/access-token': () =>
    json({ status: 0, access_token: jwt({ sub: 'user42', region: 'aws:ap-southeast-1' }) }),
  '/device-app/device/list': () => encrypted({ status: 0, data_devices: devices }),
  '/device-app/device/sn-sign': () =>
    encrypted({ status: 0, data: { signature: { [SERIAL]: 'c2ln' } } }),
  '/device-app/e2ee/gen_key': () =>
    encrypted({
      status: 0,
      data: { private_key_base64: btoa(PEM), public_key_base64: btoa('pub') },
    }),
});

afterEach(() => vi.unstubAllGlobals());

describe('unlock', () => {
  it('returns keys for owned serial', async () => {
    const calls = stubPlaud(goodRoutes());
    const store = createFakePlaudKeyStore();

    const keys = await unlockDevice(SERIAL, creds, { store });

    expect(keys).toEqual({
      serial: SERIAL,
      snSignature: 'c2ln',
      accountPrivateKeyPem: PEM,
      bindToken: 'user42'.padEnd(32, '0'),
    });
    expect(await store.get(SERIAL)).toEqual(keys);
    expect(calls[0].init.body).toContain('username=me%40example.com');
    expect(calls.slice(1).every((c) => c.url.startsWith('https://api-apse1.plaud.ai/'))).toBe(true);
    expect(
      calls
        .slice(1)
        .every((c) =>
          (c.init.headers as Record<string, string>).Authorization?.startsWith('Bearer '),
        ),
    ).toBe(true);
  });

  it('bad login is reported', async () => {
    stubPlaud({ '/auth/access-token': () => json({ status: 21011, msg: 'bad credentials' }, 401) });
    await expect(unlockDevice(SERIAL, creds)).rejects.toBeInstanceOf(PlaudBadLoginError);
  });

  it('unknown serial is reported', async () => {
    stubPlaud(goodRoutes([{ sn: '111111111111' }]));
    await expect(unlockDevice(SERIAL, creds)).rejects.toBeInstanceOf(PlaudSerialNotOnAccountError);
  });

  it('network failure is reported', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Network request failed');
    });
    await expect(unlockDevice(SERIAL, creds)).rejects.toBeInstanceOf(PlaudNetworkError);
  });

  it('server error is a network failure, not a bad login', async () => {
    stubPlaud({ '/auth/access-token': () => json({}, 503) });
    await expect(unlockDevice(SERIAL, creds)).rejects.toBeInstanceOf(PlaudNetworkError);
  });
});

describe('keyStore', () => {
  it('round-trip per serial', async () => {
    const values = new Map<string, string>();
    const store = createPlaudKeyStore({
      getItemAsync: async (k) => values.get(k) ?? null,
      setItemAsync: async (k, v) => void values.set(k, v),
      deleteItemAsync: async (k) => void values.delete(k),
    });
    const a = { serial: 'AB:01', snSignature: 's1', accountPrivateKeyPem: 'p1', bindToken: 't1' };
    const b = { ...a, serial: 'CD-02', snSignature: 's2' };

    await store.set(a);
    await store.set(b);

    expect(await store.get('AB:01')).toEqual(a);
    expect(await store.get('CD-02')).toEqual(b);
    await store.remove('AB:01');
    expect(await store.get('AB:01')).toBeNull();
    expect(await store.get('CD-02')).toEqual(b);
    expect([...values.keys()].every((k) => /^[A-Za-z0-9._-]+$/.test(k))).toBe(true);
  });
});
