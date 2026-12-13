// Pictures for the landing page (scribeworks.app): the phone app's Recordings list, the Record screen, the voice recorder
// and a file shared in. The area files are read in plain Node, so the app's modules load lazily, inside the seeds.
import { createElement } from 'react';
import type { Services } from '../../src/services/Services';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

const frame = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

type Mic = import('../../src/core/recorder/fakeMicSource').FakeMicSource;
let mic: Mic | undefined;
let Screen: () => import('react').JSX.Element | null = () => null;

async function seedRecord(): Promise<Partial<Services>> {
  const [{ createFakeMicSource }, { createFakeCardPermission }, sample] = await Promise.all([
    import('../../src/core/recorder/fakeMicSource'),
    import('../../src/core/recorder/fakeCardPermission'),
    import('./sample'),
  ]);
  const { RecordScreen } = await import('../../src/screens/record/RecordScreen');
  Screen = () => createElement(RecordScreen);
  mic = createFakeMicSource();
  return { ...sample.seedSession(), mic, cardPermission: createFakeCardPermission(true) };
}

// Press Record and play a level meter on the fake mic, so the screen shows a timer and moving bars.
async function driveMeter(endMs: number): Promise<void> {
  await frame();
  document.querySelector<HTMLElement>('[aria-label="Record"]')?.click();
  await frame();
  const steps = 13;
  for (let i = 0; i < steps; i++) {
    mic!.setStatus({
      phase: 'recording',
      id: 'harness',
      elapsedMs: endMs - (steps - i) * 100,
      meteringDb: -60 + 45 * Math.abs(Math.sin(i / 3)) * (0.6 + 0.4 * Math.cos(i)),
      bookmarkCount: 0,
    });
    await frame();
  }
  mic!.setStatus({
    phase: 'recording',
    id: 'harness',
    elapsedMs: endMs,
    meteringDb: null,
    bookmarkCount: 0,
  });
  await frame(400);
}

// The voice recorder's own page, copying its new recordings in the background.
async function seedRecorder(): Promise<Partial<Services>> {
  const [{ createFakeDeviceSources }, { createFakeNearbyDevicesStore }, sample] = await Promise.all(
    [
      import('../../src/core/sources/fakeDeviceSources'),
      import('../../src/core/devices/fakeNearbyDevicesStore'),
      import('./sample'),
    ],
  );
  const { PlaudDeviceScreen } = await import('../../src/screens/plaud/PlaudDeviceScreen');
  Screen = () => createElement(PlaudDeviceScreen);
  const found = {
    sourceKind: 'plaud' as const,
    id: 'p1',
    name: sample.sourceName,
    protocolVersion: 20,
    serial: 'SAMPLE-0001',
    firmware: '1.7',
  };
  const real = createFakeDeviceSources();
  const base = real.add(found);
  await base.unlock({ email: sample.cast.alex.email, password: 'x' });
  const item = (
    externalId: string,
    recordedAt: string,
    durationMs: number,
    mb: number,
    copied = false,
  ) => ({
    externalId,
    recordedAt,
    durationMs,
    sizeBytes: mb * 1_000_000,
    copied,
  });
  const patched = {
    ...base,
    info: async () => ({ batteryPct: 64, storageUsedPct: 18, firmware: '1.7' }),
    list: async () => [
      item('1', '2026-12-05T10:02:00+07:00', 2538000, 19.4),
      item('2', '2026-12-05T07:15:00+07:00', 1084000, 8.3),
      item('3', '2026-12-04T16:40:00+07:00', 411000, 3.1),
      item('4', '2026-12-04T14:00:00+07:00', 3520000, 26.4, true),
      item('5', '2026-12-03T10:00:00+07:00', 1915000, 14.4, true),
    ],
  };
  harness.params = { id: found.id };
  return {
    ...sample.seedSession(),
    deviceSources: {
      ...real,
      list: () => [patched],
      get: (id: string) => (id === found.id ? patched : undefined),
    },
    nearbyDevices: createFakeNearbyDevicesStore([
      {
        sourceKind: 'plaud',
        id: found.id,
        name: found.name,
        batteryPct: 64,
        newCount: 3,
        state: 'copying',
        progress: 0.38,
      },
    ]),
  };
}

export const scenarios: Record<string, Scenario> = {
  // The Recordings list: five finished recordings from three sources.
  'pic-landing-phone-recordings': {
    Screen: () => createElement(Screen),
    seed: async () => {
      const [{ RecordingsScreen }, sample] = await Promise.all([
        import('../../src/screens/home/RecordingsScreen'),
        import('./sample'),
      ]);
      Screen = () => createElement(RecordingsScreen, { now: sample.now });
      return { ...(await sample.seedRecordings()), ...sample.seedSession() };
    },
    tabBar: 'recordings',
  },
  // Recording with the phone mic.
  'pic-landing-phone-record': {
    Screen: () => createElement(Screen),
    seed: seedRecord,
    after: () => driveMeter(767000),
    nav: { title: 'New recording', back: true },
  },
  'pic-landing-phone-recorder': {
    Screen: () => createElement(Screen),
    seed: seedRecorder,
    nav: { title: 'Voice recorder', back: true },
  },
  // An audio file shared in from another app.
  'pic-landing-phone-share-in': {
    Screen: () => createElement(Screen),
    seed: async () => {
      const [{ SharedScreen }, sample] = await Promise.all([
        import('../../src/screens/shared/SharedScreen'),
        import('./sample'),
      ]);
      Screen = () => createElement(SharedScreen);
      // The harness's file source knows this one file (stubs/useFileSource.ts), a voice note shared from WhatsApp.
      harness.shared = {
        files: [
          {
            path: 'file:///shared/PTT-20261202-WA0007.opus',
            fileName: 'PTT-20261202-WA0007.opus',
            mimeType: 'audio/ogg',
          },
        ],
      };
      return sample.seedSession();
    },
    nav: { title: 'Add to ScribeWorks', back: true },
  },
};
