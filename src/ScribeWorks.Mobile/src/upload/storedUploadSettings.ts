import {
  defaultUploadSettings,
  type UploadSettings,
  type UploadSettingsValue,
} from '../core/upload/UploadSettings';

export interface UploadSettingsPort {
  load(): Promise<Partial<UploadSettingsValue> | null>;
  save(value: UploadSettingsValue): Promise<void>;
}

export interface StoredUploadSettings extends UploadSettings {
  // Resolves once the saved value has been read.
  ready: Promise<void>;
}

// keepAudioDays 0 means keep audio forever; the screen offers 7, 30, 90 or forever.
export function createStoredUploadSettings(port: UploadSettingsPort): StoredUploadSettings {
  let value: UploadSettingsValue = { ...defaultUploadSettings };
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
