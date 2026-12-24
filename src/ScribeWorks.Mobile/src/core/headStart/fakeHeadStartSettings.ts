import {
  defaultHeadStartSettings,
  type HeadStartPlatform,
  type HeadStartSettings,
  type HeadStartSettingsValue,
} from './HeadStartSettings';

export function createFakeHeadStartSettings(
  initial: Partial<HeadStartSettingsValue> = {},
  platform: HeadStartPlatform = 'android',
): HeadStartSettings {
  let value: HeadStartSettingsValue = { ...defaultHeadStartSettings(platform), ...initial };
  const listeners = new Set<() => void>();
  return {
    ready: Promise.resolve(),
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
