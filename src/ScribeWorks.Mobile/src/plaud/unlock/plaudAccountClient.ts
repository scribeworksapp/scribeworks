import { base64urlDecode, fernetDecrypt } from './plaudFernet';
import { PlaudBadLoginError, PlaudNetworkError, PlaudSerialNotOnAccountError } from './plaudErrors';

export interface PlaudCredentials {
  email: string;
  password: string;
}

export interface PlaudAccountClient {
  // Signs in once and returns the account's unlock material for one device serial. Throws PlaudBadLoginError,
  // PlaudSerialNotOnAccountError or PlaudNetworkError.
  fetchUnlockMaterial(serial: string, credentials: PlaudCredentials): Promise<UnlockMaterial>;
}

export interface UnlockMaterial {
  snSignature: string;
  accountPrivateKeyPem: string;
  bindToken: string;
}

// Endpoints, as roopen219/plaude-archiver documents them (PLAUD_NOTE_PRO_PROTOCOL.md). The sign-in path is not
// documented there: it is Plaud's consumer-app password grant.
const DEFAULT_HOST = 'https://api.plaud.ai';
const LOGIN_PATH = '/auth/access-token';
const DEVICE_LIST_PATH = '/device-app/device/list';
const SN_SIGN_PATH = '/device-app/device/sn-sign';
const GEN_KEY_PATH = '/device-app/e2ee/gen_key';

interface Envelope {
  status?: number;
  code?: number;
  msg?: string;
  data?: Record<string, unknown>;
  access_token?: string;
  data_devices?: { sn?: string }[];
}

interface Reply {
  httpStatus: number;
  envelope: Envelope;
  host: string;
}

async function send(host: string, path: string, init: RequestInit, token?: string): Promise<Reply> {
  // A region redirect arrives as status -302 with the right host; follow it once.
  let currentHost = host;
  for (let attempt = 0; attempt < 2; attempt++) {
    const headers: Record<string, string> = {
      'app-platform': 'web',
      'edit-from': 'web',
      'X-Encrypt-Response': '1',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    let response: Response;
    let text: string;
    try {
      response = await fetch(currentHost + path, { ...init, headers });
      text = await response.text();
    } catch (error) {
      throw new PlaudNetworkError(error instanceof Error ? error.message : 'request failed');
    }
    if (response.status >= 500) throw new PlaudNetworkError(`HTTP ${response.status}`);
    let envelope: Envelope;
    try {
      const plain = response.headers.get('x-encrypt-response') === '1' ? fernetDecrypt(text) : text;
      envelope = JSON.parse(plain) as Envelope;
    } catch {
      throw new PlaudNetworkError(`unreadable reply from ${path}`);
    }
    const status = envelope.status ?? envelope.code;
    const api = (envelope.data?.domains as { api?: string } | undefined)?.api;
    if (status === -302 && api) {
      currentHost = api;
      continue;
    }
    return { httpStatus: response.status, envelope, host: currentHost };
  }
  throw new PlaudNetworkError('region redirect loop');
}

const REGION_HOSTS: Record<string, string> = {
  'aws:ap-southeast-1': 'https://api-apse1.plaud.ai',
  'aws:us-east-1': 'https://api-use1.plaud.ai',
  'aws:eu-central-1': 'https://api-euc1.plaud.ai',
  'aws:us-west-2': 'https://api-usw2.plaud.ai',
};

function tokenClaims(token: string): { sub?: string; region?: string } {
  try {
    return JSON.parse(new TextDecoder().decode(base64urlDecode(token.split('.')[1]))) as {
      sub?: string;
      region?: string;
    };
  } catch {
    return {};
  }
}

function failed(what: string, envelope: Envelope): PlaudNetworkError {
  return new PlaudNetworkError(`${what}: ${envelope.msg ?? 'unexpected reply'}`);
}

export function createPlaudAccountClient(): PlaudAccountClient {
  return {
    async fetchUnlockMaterial(serial, credentials) {
      const login = await send(DEFAULT_HOST, LOGIN_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          username: credentials.email,
          password: credentials.password,
          client_id: 'web',
        }).toString(),
      });
      const token =
        login.envelope.access_token ?? (login.envelope.data?.access_token as string | undefined);
      if (!token) {
        if (login.httpStatus >= 400 && login.httpStatus < 500) throw new PlaudBadLoginError();
        if ((login.envelope.status ?? 0) !== 0) throw new PlaudBadLoginError();
        throw failed('sign-in', login.envelope);
      }
      const claims = tokenClaims(token);
      if (!claims.sub) throw new PlaudNetworkError('sign-in: no user id in the token');
      const host = (claims.region && REGION_HOSTS[claims.region]) || login.host;
      const json = { 'Content-Type': 'application/json' };

      const list = await send(host, DEVICE_LIST_PATH, { method: 'GET' }, token);
      if ((list.envelope.status ?? -1) !== 0) throw failed('device list', list.envelope);
      const devices =
        list.envelope.data_devices ??
        (list.envelope.data?.data_devices as { sn?: string }[] | undefined) ??
        [];
      if (!devices.some((d) => d.sn === serial)) throw new PlaudSerialNotOnAccountError(serial);

      const sign = await send(
        host,
        SN_SIGN_PATH,
        { method: 'POST', headers: json, body: JSON.stringify({ sns: [serial] }) },
        token,
      );
      const signature = ((sign.envelope.data?.signature as Record<string, string> | undefined) ??
        {})[serial];
      if ((sign.envelope.status ?? -1) !== 0 || !signature) throw failed('sn-sign', sign.envelope);

      const gen = await send(
        host,
        GEN_KEY_PATH,
        { method: 'POST', headers: json, body: '{}' },
        token,
      );
      const privateB64 = gen.envelope.data?.private_key_base64;
      if ((gen.envelope.status ?? -1) !== 0 || typeof privateB64 !== 'string')
        throw failed('gen_key', gen.envelope);

      return {
        snSignature: signature,
        accountPrivateKeyPem: new TextDecoder().decode(
          Uint8Array.from(atob(privateB64), (c) => c.charCodeAt(0)),
        ),
        bindToken: claims.sub.padEnd(32, '0'),
      };
    },
  };
}
