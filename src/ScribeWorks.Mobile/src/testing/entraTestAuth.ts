import type { Session } from '../core/session/SessionStore';
import { createAuthHeaderSource } from '../auth/createAuthHeaderSource';
import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createFakeEntraSignIn } from '../signIn/entra/fakeEntraSignIn';
import { createFakeEntraTokenStore } from '../signIn/entra/fakeEntraTokenStore';
import { golden } from '../upload/goldenShape';

export const placeholderEntra: NonNullable<Session['entra']> = {
  tenant: '11111111-2222-3333-4444-555555555555',
  clientId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  scope: 'https://scribe-example.msappproxy.net/user_impersonation',
};

export function entraSession(over: Partial<Session> = {}): Session {
  return {
    serverUrl: 'https://scribe.example.com/',
    secret: 'swd_secret',
    deviceId: 'd1',
    me: golden('identity/me.json') as Session['me'],
    entra: placeholderEntra,
    ...over,
  };
}

export function createEntraAuthHeaders(
  session: Session,
  options: {
    refreshToken?: string;
    access?: { accessToken: string; expiresAt: number } | null;
    now?: () => number;
  } = {},
): { sessionStore: ReturnType<typeof createFakeSessionStore>; authHeaders: AuthHeaderSource } {
  const sessionStore = createFakeSessionStore(session);
  const tokenBacking = {
    refreshToken: options.refreshToken ?? 'refresh',
    access: options.access ?? null,
  };
  const tokens = createFakeEntraTokenStore(tokenBacking);
  const authHeaders = createAuthHeaderSource(
    sessionStore,
    tokens,
    createFakeEntraSignIn(),
    options.now ?? (() => 0),
  );
  return { sessionStore, authHeaders };
}
