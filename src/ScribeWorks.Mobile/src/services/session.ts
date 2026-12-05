import * as SecureStore from 'expo-secure-store';
import type { SessionStore } from '../core/session/SessionStore';
import { createSecureSessionStore } from '../session/secureSessionStore';

export function createSession(): SessionStore {
  return createSecureSessionStore(SecureStore);
}
