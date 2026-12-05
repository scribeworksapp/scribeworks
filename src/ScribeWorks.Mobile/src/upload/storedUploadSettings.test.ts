import { describe, expect, it } from 'vitest';
import type { UploadSettingsValue } from '../core/upload/UploadSettings';
import { createStoredUploadSettings } from './storedUploadSettings';

describe('storedUploadSettings', () => {
  it('defaults, saves each change and reloads it', async () => {
    let saved: Partial<UploadSettingsValue> | null = null;
    const port = {
      load: async () => saved,
      save: async (v: UploadSettingsValue) => void (saved = v),
    };
    const first = createStoredUploadSettings(port);
    await first.ready;
    expect(first.get()).toEqual({ uploadAudio: true, useMobileData: false, keepAudioDays: 30 });
    let notified = 0;
    first.subscribe(() => notified++);
    await first.set({ useMobileData: true, keepAudioDays: 0 });
    expect(notified).toBe(1);

    const second = createStoredUploadSettings(port);
    await second.ready;
    expect(second.get()).toEqual({ uploadAudio: true, useMobileData: true, keepAudioDays: 0 });
  });
});
