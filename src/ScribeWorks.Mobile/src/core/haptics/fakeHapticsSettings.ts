import type { HapticsSettings } from './HapticsSettings';

export function createFakeHapticsSettings(enabled = true): HapticsSettings {
  let value = enabled;
  const listeners = new Set<() => void>();
  return {
    isEnabled: async () => value,
    async setEnabled(on) {
      value = on;
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
