import type { Session } from '../core/session/SessionStore';
import { appUrl } from '../upload/appUrl';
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
  if (me.signedIn !== true || (me.state !== 'approved' && me.state !== 'pending')) {
    throw new ExchangeError(null);
  }
  return { serverUrl, secret, deviceId: session.id, me: me as unknown as Me };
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
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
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
