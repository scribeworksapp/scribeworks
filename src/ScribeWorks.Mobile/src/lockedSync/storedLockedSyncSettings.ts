import {
  defaultLockedSyncSettings,
  type LockedSyncSettings,
  type LockedSyncSettingsValue,
} from '../core/lockedSync/LockedSyncSettings';

export interface LockedSyncSettingsPort {
  load(): Promise<Partial<LockedSyncSettingsValue> | null>;
  save(value: LockedSyncSettingsValue): Promise<void>;
}

export interface StoredLockedSyncSettings extends LockedSyncSettings {
  // Resolves once the saved value has been read.
  ready: Promise<void>;
}

export function createStoredLockedSyncSettings(
  port: LockedSyncSettingsPort,
): StoredLockedSyncSettings {
  let value: LockedSyncSettingsValue = { ...defaultLockedSyncSettings };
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
