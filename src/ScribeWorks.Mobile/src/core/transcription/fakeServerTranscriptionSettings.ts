import {
  defaultServerTranscriptionSettings,
  type ServerTranscriptionSettingsStore,
  type ServerTranscriptionSettingsValue,
} from './ServerTranscriptionSettings';

export function createFakeServerTranscriptionSettings(
  seed: Partial<ServerTranscriptionSettingsValue> = {},
): ServerTranscriptionSettingsStore {
  let value: ServerTranscriptionSettingsValue = { ...defaultServerTranscriptionSettings, ...seed };
  const listeners = new Set<() => void>();
  return {
    ready: Promise.resolve(),
    get: () => value,
    set: async (patch) => {
      value = { ...value, ...patch };
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
