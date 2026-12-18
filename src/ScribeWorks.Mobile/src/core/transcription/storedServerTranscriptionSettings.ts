import {
  defaultServerTranscriptionSettings,
  type ServerTranscriptionSettingsStore,
  type ServerTranscriptionSettingsValue,
} from './ServerTranscriptionSettings';

export interface ServerTranscriptionSettingsPort {
  load(): Promise<Partial<ServerTranscriptionSettingsValue> | null>;
  save(value: ServerTranscriptionSettingsValue): Promise<void>;
}

export interface StoredServerTranscriptionSettings extends ServerTranscriptionSettingsStore {
  // Resolves once the saved value has been read.
  ready: Promise<void>;
}

export function createStoredServerTranscriptionSettings(
  port: ServerTranscriptionSettingsPort,
): StoredServerTranscriptionSettings {
  let value: ServerTranscriptionSettingsValue = { ...defaultServerTranscriptionSettings };
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  const ready = port.load().then((saved) => {
    if (saved) {
      value = { ...value, ...saved };
      notify();
    }
  });
  return {
    ready,
    get: () => value,
    async set(patch) {
      await ready;
      value = { ...value, ...patch };
      notify();
      await port.save(value);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
