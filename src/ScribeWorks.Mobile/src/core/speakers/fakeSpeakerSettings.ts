import {
  defaultSpeakerSettings,
  type SpeakerSettings,
  type SpeakerSettingsValue,
} from './SpeakerSettings';

export function createFakeSpeakerSettings(
  initial: Partial<SpeakerSettingsValue> = {},
): SpeakerSettings {
  let value: SpeakerSettingsValue = { ...defaultSpeakerSettings, ...initial };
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
