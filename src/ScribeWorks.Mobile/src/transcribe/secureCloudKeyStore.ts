import type { CloudKeyStore } from '../core/transcribe/CloudKeyStore';
import type { SecureOptions, SyncSecureStore } from '../session/secureSessionStore';

export const CLOUD_KEY = 'scribeworks.openrouterKey';

// The OpenRouter key in secure storage. Every access passes `options`, so a transcription that runs while the phone is
// locked can still read it (the iOS keychain class that also keeps it out of backups; Android ignores it). A read that
// fails because the keychain is locked throws, so the recording fails with that and is tried again, instead of saying
// there is no key.
export function createSecureCloudKeyStore(
  secure: SyncSecureStore,
  options: SecureOptions,
): CloudKeyStore {
  return {
    async load() {
      const key = secure.getItem(CLOUD_KEY, options);
      return key ? key : null;
    },
    async save(key) {
      secure.setItem(CLOUD_KEY, key, options);
    },
    async clear() {
      await secure.deleteItemAsync(CLOUD_KEY, options);
    },
  };
}
