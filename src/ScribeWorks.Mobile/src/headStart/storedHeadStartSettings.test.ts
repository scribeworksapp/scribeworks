import { describe, expect, it } from 'vitest';
import type { HeadStartSettingsValue } from '../core/headStart/HeadStartSettings';
import {
  createStoredHeadStartSettings,
  type HeadStartSettingsPort,
} from './storedHeadStartSettings';

function memoryPort(initial: Partial<HeadStartSettingsValue> | null = null) {
  const port: HeadStartSettingsPort & { saved: HeadStartSettingsValue[] } = {
    saved: [],
    load: async () => initial,
    save: async (value) => void port.saved.push(value),
  };
  return port;
}

describe('storedHeadStartSettings', () => {
  it('HeadStartSettings_WhenNothingSaved_IsOff', async () => {
    for (const platform of ['android', 'ios'] as const) {
      const settings = createStoredHeadStartSettings(memoryPort(), platform);
      await settings.ready;
      expect(settings.get()).toEqual({ whileRecording: false });
    }
  });

  it('HeadStartSettings_WhenSet_IsReadBackAfterRestart', async () => {
    const port = memoryPort();
    const settings = createStoredHeadStartSettings(port, 'android');
    let notified = 0;
    settings.subscribe(() => notified++);
    await settings.set({ whileRecording: true });
    expect(settings.get()).toEqual({ whileRecording: true });
    expect(notified).toBe(1);

    const reloaded = createStoredHeadStartSettings(memoryPort(port.saved.at(-1)), 'android');
    await reloaded.ready;
    expect(reloaded.get()).toEqual({ whileRecording: true });
  });

  it('takes the default for a file without the key', async () => {
    const settings = createStoredHeadStartSettings(memoryPort({}), 'ios');
    await settings.ready;
    expect(settings.get()).toEqual({ whileRecording: false });
  });
});
