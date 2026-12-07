import {
  defaultSpeakerSettings,
  type SpeakerSettings,
  type SpeakerSettingsValue,
} from '../core/speakers/SpeakerSettings';

export interface SpeakerSettingsPort {
  load(): Promise<Partial<SpeakerSettingsValue> | null>;
  save(value: SpeakerSettingsValue): Promise<void>;
}

export interface StoredSpeakerSettings extends SpeakerSettings {
  // Resolves once the saved value has been read.
  ready: Promise<void>;
}

export function createStoredSpeakerSettings(port: SpeakerSettingsPort): StoredSpeakerSettings {
  let value: SpeakerSettingsValue = { ...defaultSpeakerSettings };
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
