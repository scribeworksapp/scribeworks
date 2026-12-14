// Single fetch wrapper for all API calls. The browser sends the sign-in cookie
// itself (same origin), so nothing is stored here. It parses the API's { error }
// body on failure and sends every 401 to the sign-in page, with the current
// location as returnTo, through the registered handler.
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    // The field a 400 is about, when the body names one (ErrorResponse.field).
    public readonly field?: string,
  ) {
    super(message);
  }
}

export function signInUrl(returnTo: string): string {
  return `/sign-in?returnTo=${encodeURIComponent(returnTo)}`;
}

// POST /api/auth/password's 401 says the email and password don't match: an answer the sign-in form shows, not a session
// that ended, so it never goes to the sign-in page.
const ANSWER_401_PATHS: ReadonlySet<string> = new Set(['/api/auth/password']);

let onUnauthorized: (signInUrl: string) => void = (url) => window.location.assign(url);

export function setOnUnauthorized(handler: (signInUrl: string) => void): void {
  onUnauthorized = handler;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  return send<T>(path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

// Sends the Blob itself as the body (not multipart, not base64), with its own type as the content type.
async function requestBlob<T>(method: string, path: string, body: Blob): Promise<T> {
  return send<T>(path, {
    method,
    headers: { 'Content-Type': body.type || 'application/octet-stream' },
    body,
  });
}

// Throws for a response that is not ok, as every call does: a 401 goes to the sign-in page through the registered handler,
// any other status becomes an ApiError with the body's { error } text. A caller that reads more of the body clones the
// response first.
export async function throwIfNotOk(path: string, response: Response): Promise<void> {
  if (response.status === 401 && !ANSWER_401_PATHS.has(path)) {
    onUnauthorized(signInUrl(window.location.pathname + window.location.search));
    throw new ApiError('Not authorized', 401);
  }
  if (!response.ok) {
    const { message, field } = await errorBody(response);
    throw new ApiError(message, response.status, field);
  }
}

async function send<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, credentials: 'same-origin' });
  await throwIfNotOk(path, response);
  return response.status === 204 ? (undefined as T) : response.json();
}

async function errorBody(response: Response): Promise<{ message: string; field?: string }> {
  try {
    const parsed = (await response.json()) as { error?: string; field?: string | null };
    return {
      message: parsed.error ?? `Request failed (${response.status})`,
      field: parsed.field ?? undefined,
    };
  } catch {
    return { message: `Request failed (${response.status})` };
  }
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
  // Raw body, for audio: the Blob is sent as it is.
  sendBlob: <T>(method: string, path: string, body: Blob) => requestBlob<T>(method, path, body),
};
