import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { SessionStore } from '../core/session/SessionStore';
import { createSecureSessionStore } from '../session/secureSessionStore';

export function createSession(): SessionStore {
  return createSecureSessionStore(
    SecureStore,
    { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY },
    Platform.OS === 'ios',
  );
}
