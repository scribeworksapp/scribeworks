import {
  defaultLockedSyncSettings,
  type LockedSyncSettings,
  type LockedSyncSettingsValue,
} from './LockedSyncSettings';

export function createFakeLockedSyncSettings(
  initial: Partial<LockedSyncSettingsValue> = {},
): LockedSyncSettings {
  let value: LockedSyncSettingsValue = { ...defaultLockedSyncSettings, ...initial };
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    async set(patch) {
      value = { ...value, ...patch };
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
