import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { SessionStore } from '../core/session/SessionStore';
import { createSecureSessionStore } from '../session/secureSessionStore';

export const sessionSecureOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
} as const;

export function createSession(): SessionStore {
  return createSecureSessionStore(SecureStore, sessionSecureOptions, Platform.OS === 'ios');
}
