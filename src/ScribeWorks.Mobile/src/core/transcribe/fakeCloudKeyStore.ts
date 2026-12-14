import type { CloudKeyStore } from './CloudKeyStore';

export function createFakeCloudKeyStore(initial: string | null = null): CloudKeyStore {
  let key = initial;
  return {
    load: async () => key,
    save: async (next) => {
      key = next;
    },
    clear: async () => {
      key = null;
    },
  };
}
