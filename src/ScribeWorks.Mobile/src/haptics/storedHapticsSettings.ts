import type { HapticsSettings } from '../core/haptics/HapticsSettings';

export interface HapticsSettingsPort {
  load(): Promise<{ enabled?: boolean } | null>;
  save(value: { enabled: boolean }): Promise<void>;
}

// On until the person turns it off (D8).
export function createStoredHapticsSettings(port: HapticsSettingsPort): HapticsSettings {
  let enabled = true;
  const listeners = new Set<() => void>();
  const ready = port.load().then((saved) => {
    if (typeof saved?.enabled === 'boolean') {
      enabled = saved.enabled;
      listeners.forEach((l) => l());
    }
  });
  return {
    async isEnabled() {
      await ready;
      return enabled;
    },
    async setEnabled(on) {
      await ready;
      enabled = on;
      listeners.forEach((l) => l());
      await port.save({ enabled });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
