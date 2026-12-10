import type { VoicePrintStore } from './VoicePrintStore';
import type { StoredPrint } from './types';

export function createFakeVoicePrintStore(initial: StoredPrint | null = null): VoicePrintStore {
  let value = initial;
  return {
    load: async () => (value ? structuredClone(value) : null),
    save: async (print) => {
      value = structuredClone(print);
    },
    clear: async () => {
      value = null;
    },
  };
}
