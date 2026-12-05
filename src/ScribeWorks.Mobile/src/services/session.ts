import type { SessionStore } from '../core/session/SessionStore';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';

// TODO: replace with the secure-storage session store
export function createSession(): SessionStore {
  return createFakeSessionStore();
}
