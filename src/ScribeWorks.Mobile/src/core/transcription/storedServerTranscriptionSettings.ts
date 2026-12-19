import {
  defaultServerTranscriptionSettings,
  type ServerTranscriptionSettingsStore,
  type ServerTranscriptionSettingsValue,
} from './ServerTranscriptionSettings';

export interface ServerTranscriptionSettingsPort {
  load(): Promise<Partial<ServerTranscriptionSettingsValue> | null>;
  save(value: ServerTranscriptionSettingsValue): Promise<void>;
}

export function createStoredServerTranscriptionSettings(
  port: ServerTranscriptionSettingsPort,
): ServerTranscriptionSettingsStore {
  let value: ServerTranscriptionSettingsValue = { ...defaultServerTranscriptionSettings };
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  // A file that can't be read is the same as none: off. Adding a recording waits for this, so it must not fail.
  const ready = port.load().then(
    (saved) => {
      if (saved) {
        value = { ...value, ...saved };
        notify();
      }
    },
    () => undefined,
  );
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
