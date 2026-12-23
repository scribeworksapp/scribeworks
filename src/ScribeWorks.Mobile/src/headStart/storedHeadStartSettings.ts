import {
  defaultHeadStartSettings,
  type HeadStartPlatform,
  type HeadStartSettings,
  type HeadStartSettingsValue,
} from '../core/headStart/HeadStartSettings';

export interface HeadStartSettingsPort {
  load(): Promise<Partial<HeadStartSettingsValue> | null>;
  save(value: HeadStartSettingsValue): Promise<void>;
}

export function createStoredHeadStartSettings(
  port: HeadStartSettingsPort,
  platform: HeadStartPlatform,
): HeadStartSettings {
  let value: HeadStartSettingsValue = defaultHeadStartSettings(platform);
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
