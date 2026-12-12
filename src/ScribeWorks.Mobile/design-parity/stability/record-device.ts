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
};
