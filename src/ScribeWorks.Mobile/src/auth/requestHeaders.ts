import type { Session } from '../core/session/SessionStore';

export const SCRIBEWORKS_KEY_HEADER = 'X-ScribeWorks-Key';

// C-E5: how signed-in API calls authenticate. The device secret stays in Authorization until the session carries Entra
// settings; then Entra holds Authorization and the device key moves to X-ScribeWorks-Key.
export function requestHeaders(
  session: Session,
  entraAccessToken: string | null,
): Record<string, string> {
  if (!session.entra) {
    return { Authorization: `Bearer ${session.secret}` };
  }
  if (entraAccessToken) {
    return {
      Authorization: `Bearer ${entraAccessToken}`,
      [SCRIBEWORKS_KEY_HEADER]: session.secret,
    };
  }
  return { [SCRIBEWORKS_KEY_HEADER]: session.secret };
}

// Anonymous exchange before a device key exists: only the Entra access token.
export function exchangeHeaders(entraAccessToken: string): Record<string, string> {
  return { Authorization: `Bearer ${entraAccessToken}` };
}
