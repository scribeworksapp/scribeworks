import { describe, expect, it } from 'vitest';
import type { NearbyDevice } from '../core/devices/NearbyDevicesStore';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { createFakeDeviceDiscovery } from '../core/sources/fakeDeviceSources';
import { makeContainer, makeOggOpus } from './container/testing/makeContainer';
import { createPlaudDeviceStore } from './plaudDeviceStore';
import { createPlaudSource } from './PlaudSource';
import { createMemoryCopyFiles, createMemoryDeviceSettings } from './PlaudSourceTestKit';
import { createFakePlaudDevice } from './testing/FakePlaudDevice';
import { createFakePlaudKeyStore } from './unlock/fakePlaudKeyStore';

const SERIAL = '8810000000000001';
const discovered = {
  sourceKind: 'plaud' as const,
  id: SERIAL,
  name: 'Voice recorder',
  protocolVersion: 20,
};

describe('deviceStore', () => {
  it('deviceStore: reports copying progress', async () => {
    const ogg = makeOggOpus(120);
    const device = createFakePlaudDevice({ initialMaxWrite: 247, recordings: [] });
    device.recordings.push(
      ...[1_765_000_000, 1_765_100_000].map((id) => ({
        id,
        bytes: makeContainer(ogg, device.keys),
      })),
    );
    const keyStore = createFakePlaudKeyStore();
    await keyStore.set(device.keys);
    let clock = 1_000;
    const store = createPlaudDeviceStore({
      discovery: createFakeDeviceDiscovery([discovered]),
      now: () => clock,
      createSource: (found, hooks) =>
        createPlaudSource({
          discovered: found,
          hooks,
          keyStore,
          repo: createMemoryRepo(),
          files: createMemoryCopyFiles(),
          settings: createMemoryDeviceSettings(),
          pipeline: { kick: () => undefined },
          connect: async () => device.link,
        }),
    });

    await store.watch(new AbortController().signal);
    expect(store.nearby.list()).toMatchObject([
      { id: SERIAL, state: 'idle', progress: 0, newCount: 0 },
    ]);

    const snapshots: NearbyDevice[] = [];
    store.nearby.subscribe(() => snapshots.push(...store.nearby.list()));
    const source = store.sources.add(discovered);
    expect(store.sources.add(discovered)).toBe(source);
    await source.syncNew(new AbortController().signal, () => undefined);

    const copying = snapshots.filter((s) => s.state === 'copying');
    expect(copying[0]).toMatchObject({ newCount: 2, progress: 0 });
    const midway = copying.map((s) => s.progress);
    expect(midway).toEqual([...midway].sort((a, b) => a - b));
    expect(Math.max(...midway)).toBeGreaterThan(0.9);
    expect(midway.some((p) => p > 0 && p < 0.5)).toBe(true);
    expect(snapshots.at(-1)).toMatchObject({ state: 'idle', progress: 0 });

    clock += 120_000;
    expect(store.nearby.list()).toEqual([]);
  });
});
