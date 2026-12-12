import { scenario } from '../areas/lazy';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// Stability scenarios of the record-device lane. Names start `stab-record-device-`. Seeds import the app lazily:
// screens.spec.ts loads this file in plain Node.

// The Record screen with its languages chips, recording. `status` gives the fake mic's status from ?live=.
async function recording(status: (live: string) => { elapsedMs: number; bookmarkCount: number }) {
  const [{ createFakeMicSource }, { createFakeCardPermission }, s] = await Promise.all([
    import('../../src/core/recorder/fakeMicSource'),
    import('../../src/core/recorder/fakeCardPermission'),
    import('../seeds'),
  ]);
  const mic = createFakeMicSource();
  const services = {
    mic,
    cardPermission: createFakeCardPermission(false),
    ...(await s.seedLanguages(
      [
        { code: 'en', on: true },
        { code: 'th', on: true },
        { code: 'ja', on: false },
      ],
      'whisper-small',
    )),
  };
  return {
    services,
    drive: async () => {
      const frame = () => new Promise((resolve) => setTimeout(resolve, 30));
      await frame();
      document.querySelector<HTMLElement>('[aria-label="Record"]')?.click();
      await frame();
      mic.setStatus({
        phase: 'recording',
        id: 'harness',
        meteringDb: -30,
        ...status(harness.live ?? '0'),
      });
      // One tick of the screen (200 ms) to read the status.
      await new Promise((resolve) => setTimeout(resolve, 400));
    },
  };
}

// The paired recorder's screen, as the P8 scenario seeds it, with `items` on it; the first uncopied one is being copied.
async function device(
  items: (s: typeof import('../seeds')) => ReturnType<typeof import('../seeds').item>[],
  progress: number,
) {
  const [s, { createFakeNearbyDevicesStore }, { createFakeDeviceSources }] = await Promise.all([
    import('../seeds'),
    import('../../src/core/devices/fakeNearbyDevicesStore'),
    import('../../src/core/sources/fakeDeviceSources'),
  ]);
  const real = createFakeDeviceSources();
  const base = real.add(s.plaudNote);
  await base.unlock({ email: 'joel@example.com', password: 'x' });
  const patched = {
    ...base,
    info: async () => ({ batteryPct: 64, storageUsedPct: 18, firmware: '1.7' }),
    list: async () => items(s),
  };
  harness.params = { id: s.plaudNote.id };
  return {
    deviceSources: { ...real, list: () => [patched], get: () => patched },
    nearbyDevices: createFakeNearbyDevicesStore([
      {
        sourceKind: 'plaud' as const,
        id: s.plaudNote.id,
        name: s.plaudNote.name,
        batteryPct: 64,
        newCount: 3,
        state: 'copying' as const,
        progress,
      },
    ]),
  };
}

let drive: (() => Promise<void>) | undefined;

export const scenarios: Record<string, Scenario> = {
  // ?live= is the bookmark count.
  'stab-record-device-bookmarks': scenario({
    screen: (s) => s.RecordScreen,
    seed: () => async () => {
      const r = await recording((live) => ({ elapsedMs: 767_000, bookmarkCount: Number(live) }));
      drive = r.drive;
      return r.services;
    },
    after: () => () => drive!(),
  }),
  // ?live= is the elapsed time in seconds.
  'stab-record-device-clock': scenario({
    screen: (s) => s.RecordScreen,
    seed: () => async () => {
      const r = await recording((live) => ({ elapsedMs: Number(live) * 1000, bookmarkCount: 0 }));
      drive = r.drive;
      return r.services;
    },
    after: () => () => drive!(),
  }),
  // ?live= is the copy progress (0 to 1): the pill says "Copying <n>%" on the longest row a device can hold (1:02:03, 1.4 GB).
  'stab-record-device-copy': scenario({
    screen: (s) => s.PlaudDeviceScreen,
    seed: () => () =>
      device(
        (s) => [
          s.item('1', '2026-12-05T10:02:00+07:00', 3_723_000, 1400),
          s.item('2', '2026-12-05T07:15:00+07:00', 1_084_000, 8.3),
          s.item('4', '2026-12-04T14:00:00+07:00', 3_520_000, 26.4, true),
        ],
        Number(harness.live ?? 0),
      ),
  }),
  // ?live= is the number of recordings still to copy: the header says "On the device \u00b7 <n> new".
  'stab-record-device-count': scenario({
    screen: (s) => s.PlaudDeviceScreen,
    seed: () => () =>
      device(
        (s) =>
          Array.from({ length: Number(harness.live ?? 1) }, (_, i) =>
            s.item(`n${i}`, '2026-12-05T10:02:00+07:00', 600_000, 5),
          ),
        0.5,
      ),
  }),
  // ?live= is the length of the first recording in seconds, with the size the recorder makes for it (about 27.6 MB an
  // hour, so 12 hours is 331.2 MB); a second, fixed row sits under it. The first row is being copied.
  'stab-record-device-size': scenario({
    screen: (s) => s.PlaudDeviceScreen,
    seed: () => () =>
      device((s) => {
        const seconds = Number(harness.live ?? 60);
        return [
          s.item('1', '2026-12-05T10:02:00+07:00', seconds * 1000, (seconds * 27.6) / 3600),
          s.item('2', '2026-12-05T07:15:00+07:00', 1_084_000, 8.3),
        ];
      }, 0.5),
  }),
};
