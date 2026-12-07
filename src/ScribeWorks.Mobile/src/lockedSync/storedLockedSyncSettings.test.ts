import { describe, expect, it } from 'vitest';
import type { LockedSyncSettingsValue } from '../core/lockedSync/LockedSyncSettings';
import {
  createStoredLockedSyncSettings,
  type LockedSyncSettingsPort,
} from './storedLockedSyncSettings';

function memoryPort(initial: Partial<LockedSyncSettingsValue> | null = null) {
  const port: LockedSyncSettingsPort & { saved: LockedSyncSettingsValue[] } = {
    saved: [],
    load: async () => initial,
    save: async (value) => void port.saved.push(value),
  };
  return port;
}

describe('storedLockedSyncSettings', () => {
  it('lockedSyncSettings_DefaultsAndRoundTrip', async () => {
    const port = memoryPort();
    const settings = createStoredLockedSyncSettings(port);
    await settings.ready;
    expect(settings.get()).toEqual({ transcribeWhileLocked: true, onlyWhileCharging: false });

    let notified = 0;
    settings.subscribe(() => notified++);
    await settings.set({ onlyWhileCharging: true });

    expect(settings.get()).toEqual({ transcribeWhileLocked: true, onlyWhileCharging: true });
    expect(notified).toBe(1);
    expect(port.saved.at(-1)).toEqual({ transcribeWhileLocked: true, onlyWhileCharging: true });

    const reloaded = createStoredLockedSyncSettings(memoryPort(port.saved.at(-1)));
    await reloaded.ready;
    expect(reloaded.get()).toEqual({ transcribeWhileLocked: true, onlyWhileCharging: true });
  });

  it('keeps defaults for a field the saved file lacks', async () => {
    const settings = createStoredLockedSyncSettings(memoryPort({ transcribeWhileLocked: false }));
    await settings.ready;

    expect(settings.get()).toEqual({ transcribeWhileLocked: false, onlyWhileCharging: false });
  });

  it('a set before the saved value is read waits for it', async () => {
    const settings = createStoredLockedSyncSettings(memoryPort({ onlyWhileCharging: true }));

    await settings.set({ transcribeWhileLocked: false });

    expect(settings.get()).toEqual({ transcribeWhileLocked: false, onlyWhileCharging: true });
  });
});
