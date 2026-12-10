import * as SecureStore from 'expo-secure-store';
import type { VoicePrintStore } from '../core/voice/VoicePrintStore';
import { createSecureVoicePrintStore } from '../voice/secureVoicePrintStore';
import { createFileVoicePrintMarker } from '../voice/voicePrintMarker';

export function createVoicePrintStore(): VoicePrintStore {
  return createSecureVoicePrintStore(
    SecureStore,
    { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY },
    createFileVoicePrintMarker(),
  );
}
