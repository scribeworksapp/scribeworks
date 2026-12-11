import { describe, expect, it } from 'vitest';
import { createStoredHapticsSettings, type HapticsSettingsPort } from './storedHapticsSettings';

function fakePort(initial: { enabled?: boolean } | null = null) {
  let saved = initial;
  const port: HapticsSettingsPort = {
    load: async () => saved,
    save: async (v) => void (saved = v),
  };
  return port;
}

describe('hapticsSettings', () => {
  it('on by default and round-trips', async () => {
    const port = fakePort();
    const first = createStoredHapticsSettings(port);
    expect(await first.isEnabled()).toBe(true);
    let notified = 0;
    first.subscribe(() => notified++);
    await first.setEnabled(false);
    expect(notified).toBe(1);
    expect(await first.isEnabled()).toBe(false);

    const second = createStoredHapticsSettings(port);
    expect(await second.isEnabled()).toBe(false);
    await second.setEnabled(true);
    expect(await createStoredHapticsSettings(port).isEnabled()).toBe(true);
  });
});
