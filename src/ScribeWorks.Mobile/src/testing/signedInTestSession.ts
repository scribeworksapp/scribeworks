import type { Session } from '../core/session/SessionStore';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';

export const signedInTestSession = {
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
} as const satisfies Session;

export function signedInTestStore() {
  return createFakeSessionStore(signedInTestSession);
}
