import type { PlaudKeys } from '../../core/plaud/PlaudKeys';
import type { PlaudKeyStore } from './plaudKeyStore';

export function createFakePlaudKeyStore(): PlaudKeyStore {
  const keys = new Map<string, PlaudKeys>();
  return {
    get: async (serial) => keys.get(serial) ?? null,
    set: async (value) => void keys.set(value.serial, value),
    remove: async (serial) => void keys.delete(serial),
  };
}
