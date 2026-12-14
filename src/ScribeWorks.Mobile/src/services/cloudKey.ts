import * as SecureStore from 'expo-secure-store';
import type { CloudKeyStore } from '../core/transcribe/CloudKeyStore';
import { createSecureCloudKeyStore } from '../transcribe/secureCloudKeyStore';

export function createCloudKey(): CloudKeyStore {
  return createSecureCloudKeyStore(SecureStore, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}
