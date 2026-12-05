import type { PlaudKeys } from '../../core/plaud/PlaudKeys';

// The port. The phone binds it to expo-secure-store (secureStorePlaudKeyStore.ts); tests use fakePlaudKeyStore.
export interface PlaudKeyStore {
  get(serial: string): Promise<PlaudKeys | null>;
  set(keys: PlaudKeys): Promise<void>;
  remove(serial: string): Promise<void>;
}

// The subset of expo-secure-store the store needs.
export interface SecureStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

// SecureStore keys allow only letters, digits, '.', '-' and '_'.
const keyFor = (serial: string) => `plaud-keys.${serial.replace(/[^A-Za-z0-9._-]/g, '_')}`;

export function createPlaudKeyStore(storage: SecureStorage): PlaudKeyStore {
  return {
    async get(serial) {
      const raw = await storage.getItemAsync(keyFor(serial));
      return raw === null ? null : (JSON.parse(raw) as PlaudKeys);
    },
    async set(keys) {
      await storage.setItemAsync(keyFor(keys.serial), JSON.stringify(keys));
    },
    async remove(serial) {
      await storage.deleteItemAsync(keyFor(serial));
    },
  };
}
