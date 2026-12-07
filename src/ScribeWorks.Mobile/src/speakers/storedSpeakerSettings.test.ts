import { describe, expect, it } from 'vitest';
import type { SpeakerSettingsValue } from '../core/speakers/SpeakerSettings';
import { createStoredSpeakerSettings, type SpeakerSettingsPort } from './storedSpeakerSettings';

function memoryPort(initial: Partial<SpeakerSettingsValue> | null = null) {
  const port: SpeakerSettingsPort & { saved: SpeakerSettingsValue[] } = {
    saved: [],
    load: async () => initial,
    save: async (value) => void port.saved.push(value),
  };
  return port;
}

describe('storedSpeakerSettings', () => {
  it('is on by default and persists a change', async () => {
    const port = memoryPort();
    const settings = createStoredSpeakerSettings(port);
    await settings.ready;
    expect(settings.get()).toEqual({ onPhone: true });

    let notified = 0;
    settings.subscribe(() => notified++);
    await settings.set({ onPhone: false });
    expect(settings.get()).toEqual({ onPhone: false });
    expect(notified).toBe(1);
    expect(port.saved.at(-1)).toEqual({ onPhone: false });

    const reloaded = createStoredSpeakerSettings(memoryPort(port.saved.at(-1)));
    await reloaded.ready;
    expect(reloaded.get()).toEqual({ onPhone: false });
  });

  it('keeps the default when the saved file lacks the field', async () => {
    const settings = createStoredSpeakerSettings(memoryPort({}));
    await settings.ready;
    expect(settings.get().onPhone).toBe(true);
  });
});
