import { createFakeAuthHeaderSource } from '../../auth/fakeAuthHeaderSource';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';

export const signedInSession = {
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
} as const;

export function withRecordingAuth<T extends object>(overrides: T) {
  const session = createFakeSessionStore(signedInSession);
  return {
    session,
    authHeaders: createFakeAuthHeaderSource(session),
    ...overrides,
  };
}
