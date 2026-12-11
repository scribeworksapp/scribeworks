import type { Session } from '../core/session/SessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import type { AuthHeaderSource } from './AuthHeaderSource';
import { requestHeaders } from './requestHeaders';

const session: Session = {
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

/** Framework-neutral: returns failure messages; assert `toEqual([])` in Vitest or Jest. */
export async function authHeaderSourceContract(
  make: (signedIn: boolean) => AuthHeaderSource,
): Promise<string[]> {
  const failures: string[] = [];
  const check = (ok: boolean, message: string) => {
    if (!ok) failures.push(message);
  };

  const signedOut = make(false);
  try {
    await signedOut.headers();
    failures.push('headers when signed out should throw unauthorized');
  } catch (e) {
    check(
      e instanceof ApiFailure && e.kind === 'unauthorized',
      'headers throws ApiFailure unauthorized',
    );
  }
  try {
    signedOut.cachedHeaders();
    failures.push('cachedHeaders when signed out should throw unauthorized');
  } catch (e) {
    check(
      e instanceof ApiFailure && e.kind === 'unauthorized',
      'cachedHeaders throws ApiFailure unauthorized',
    );
  }

  const signedIn = make(true);
  const expected = requestHeaders(session, null);
  check(
    JSON.stringify(await signedIn.headers()) === JSON.stringify(expected),
    'headers() matches requestHeaders for a plain session',
  );
  check(
    JSON.stringify(signedIn.cachedHeaders()) === JSON.stringify(expected),
    'cachedHeaders() matches requestHeaders for a plain session',
  );

  return failures;
}
