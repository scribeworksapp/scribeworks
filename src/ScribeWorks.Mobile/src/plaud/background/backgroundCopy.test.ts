import { describe, expect, it } from 'vitest';
import {
  createFakeDeviceSource,
  createFakeDeviceSources,
} from '../../core/sources/fakeDeviceSources';
import type { DeviceSource, DiscoveredDevice } from '../../core/sources/DeviceSource';
import type { BackgroundCopyHost } from './BackgroundCopyHost';
import { createBackgroundCopyTask } from './backgroundCopyTask';
import { followBackgroundCopySwitches } from './backgroundRegistration';

function recordingHost() {
  const calls: string[] = [];
  const host: BackgroundCopyHost = {
    registerScan: async (serials) => void calls.push(`register ${serials.join(',')}`),
    unregisterScan: async () => void calls.push('unregister'),
    showProgress: (text) => void calls.push(`progress ${text}`),
    stopService: () => void calls.push('stop'),
  };
  return { host, calls };
}

const found = (id: string): DiscoveredDevice => ({ sourceKind: 'plaud', id, name: `Note ${id}` });

async function unlockedSource(
  id: string,
  backgroundCopy: boolean,
  syncNew?: DeviceSource['syncNew'],
) {
  const source = { ...createFakeDeviceSource(found(id)), ...(syncNew ? { syncNew } : {}) };
  await source.unlock({ email: 'a@b.c', password: 'x' });
  await source.setSettings({ backgroundCopy });
  return Object.defineProperty(source, 'unlocked', { value: true });
}

function registryOf(sources: DeviceSource[]) {
  const registry = createFakeDeviceSources();
  return { ...registry, list: () => sources };
}

describe('headless task', () => {
  it('syncs only devices with background copy on', async () => {
    const synced: string[] = [];
    const on = await unlockedSource('A', true, async () => (synced.push('A'), { copied: 1 }));
    const off = await unlockedSource('B', false, async () => (synced.push('B'), { copied: 1 }));
    const { host } = recordingHost();
    await createBackgroundCopyTask({ registry: registryOf([on, off]), host })();
    expect(synced).toEqual(['A']);
  });

  it('stops service when done', async () => {
    const source = await unlockedSource('A', true, async (_signal, onProgress) => {
      onProgress({ index: 1, total: 1, externalId: 'r1', bytesDone: 5, bytesTotal: 10 });
      return { copied: 1 };
    });
    const { host, calls } = recordingHost();
    await createBackgroundCopyTask({ registry: registryOf([source]), host })();
    expect(calls).toEqual([
      'progress Copying from Note A…',
      'progress Copying from Note A…',
      'stop',
    ]);
  });

  it('stops service when sync throws', async () => {
    const bad = await unlockedSource('A', true, async () => {
      throw new Error('link dropped');
    });
    const good = await unlockedSource('B', true);
    const { host, calls } = recordingHost();
    await expect(
      createBackgroundCopyTask({ registry: registryOf([bad, good]), host })(),
    ).rejects.toThrow('link dropped');
    expect(calls.filter((c) => c === 'stop')).toHaveLength(1);
    expect(calls[calls.length - 1]).toBe('stop');
    expect(calls).toContain('progress Copying from Note B…');
  });

  it('aborts a copy that hangs past the timeout', async () => {
    const hung = await unlockedSource(
      'A',
      true,
      (signal) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
    const { host, calls } = recordingHost();
    await expect(
      createBackgroundCopyTask({ registry: registryOf([hung]), host, timeoutMs: 10 })(),
    ).rejects.toThrow('aborted');
    expect(calls[calls.length - 1]).toBe('stop');
  });
});

describe('registration', () => {
  it('switch on registers scan, off removes', async () => {
    const registry = createFakeDeviceSources();
    const source = registry.add(found('8810B30280253374'));
    const { host, calls } = recordingHost();
    const stop = followBackgroundCopySwitches(registry, host);
    await source.setSettings({ backgroundCopy: false });
    await source.setSettings({ backgroundCopy: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toEqual(['register 8810B30280253374', 'unregister', 'register 8810B30280253374']);
    stop();
  });

  it('registration: does not re-register an unchanged set', async () => {
    const registry = createFakeDeviceSources();
    const source = registry.add(found('A'));
    const { host, calls } = recordingHost();
    followBackgroundCopySwitches(registry, host);
    await source.setSettings({ deleteAfterCopy: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toEqual(['register A']);
  });
});
