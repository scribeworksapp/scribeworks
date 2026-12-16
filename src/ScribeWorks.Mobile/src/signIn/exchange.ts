import type { Session } from '../core/session/SessionStore';
import { appUrl } from '../upload/appUrl';
import { readMe } from '../core/account/readMe';
import type { Me } from '../core/upload/RecordingsApi';

// C4 exchange: POST /api/app/auth/device-sessions/exchange { code, verifier } answers 201 { session, secret, me }; a refusal is
// { error: "<code>" }.
export class ExchangeError extends Error {
  readonly code: string | null;

  constructor(code: string | null) {
    super(code ?? 'exchange_failed');
    this.name = 'ExchangeError';
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// Turns the 201 body into the stored session; anything off the golden shape is an ExchangeError, never a half session.
export function parseExchangeResponse(serverUrl: string, body: unknown): Session {
  if (!isRecord(body) || !isRecord(body.session) || !isRecord(body.me))
    throw new ExchangeError(null);
  const { session, secret, me } = body;
  if (typeof session.id !== 'string' || typeof secret !== 'string' || !secret) {
    throw new ExchangeError(null);
  }
  if (me.signedIn !== true || typeof me.state !== 'string') {
    throw new ExchangeError(null);
  }
  // An account state this build doesn't know reads as 'unknown' (readMe): the sign-in works and the screens show the
  // least they can, instead of the sign-in failing.
  return { serverUrl, secret, deviceId: session.id, me: readMe(me as unknown as Me) };
}

export async function exchangeCode(
  fetcher: typeof fetch,
  serverUrl: string,
  code: string,
  verifier: string,
  extraHeaders?: Record<string, string>,
): Promise<Session> {
  const response = await fetcher(appUrl(serverUrl, '/api/auth/device-sessions/exchange'), {
    method: 'POST',
    headers: { ...extraHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, verifier }),
  });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: no code.
  }
  if (!response.ok) {
    throw new ExchangeError(isRecord(body) && typeof body.error === 'string' ? body.error : null);
  }
  return parseExchangeResponse(serverUrl, body);
}
