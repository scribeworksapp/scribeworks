import { scenario } from '../areas/lazy';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// Stability scenarios of the home lane. Names start `stab-home-`. Seeds import the app lazily: screens.spec.ts loads this
// file in plain Node.

// The seeded repo: `count` phone-mic recordings, or the given stage rows. Loaded when the scenario is seeded.
async function memoryRepo() {
  const [{ createMemoryRepo }, { mockupsDay }] = await Promise.all([
    import('../../src/core/recordings/memoryRepo'),
    import('../seeds'),
  ]);
  let n = 0;
  return {
    mockupsDay,
    repo: createMemoryRepo({
      now: () => `${mockupsDay}T10:48:00+07:00`,
      newId: () => `rec-${++n}`,
    }),
  };
}

export const scenarios: Record<string, Scenario> = {
  // Rows in each stage that shows a percentage, with the longest titles a row can hold; ?live= is the progress (0 to 1).
  'stab-home-row': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => async () => {
      const { repo, mockupsDay } = await memoryRepo();
      const progress = Number(harness.live ?? 0);
      for (const [stage, id] of [
        ['transcribing', 'a'],
        ['copying', 'b'],
        ['diarizing', 'c'],
      ] as const) {
        const { recording } = await repo.add(
          s.row(
            'Quarterly planning with the whole product and design team, part two',
            'plaud',
            'Voice recorder',
            `${mockupsDay}T07:15:00+07:00`,
            3_599_000,
            id,
          ),
        );
        await repo.update(recording.id, { stage, progress });
      }
      return { repo };
    },
  }),
  // `live` recordings in all, one of them from a file: the chip row says "All <n>", "WhatsApp 1" and "Phone mic <n - 1>".
  'stab-home-chips': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => async () => {
      const { repo, mockupsDay } = await memoryRepo();
      const { recording } = await repo.add(
        s.row('Call', 'file', 'WhatsApp', `${mockupsDay}T09:30:00+07:00`, 60_000, 'f'),
      );
      await repo.update(recording.id, { stage: 'uploaded' });
      for (let i = 0; i < Number(harness.live ?? 1) - 1; i++) {
        const { recording } = await repo.add(
          s.row(`Note ${i}`, 'mic', 'Phone mic', `${mockupsDay}T08:41:00+07:00`, 60_000, `m${i}`),
        );
        await repo.update(recording.id, { stage: 'uploaded' });
      }
      return { repo };
    },
  }),
  // The device banner with `live` new recordings, copying.
  'stab-home-device': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: () => async () => {
      const { createFakeNearbyDevicesStore } =
        await import('../../src/core/devices/fakeNearbyDevicesStore');
      const { repo } = await memoryRepo();
      const device = {
        sourceKind: 'plaud' as const,
        id: 'p1',
        name: 'Voice recorder',
        batteryPct: 100,
        newCount: Number(harness.live ?? 1),
        state: 'copying' as const,
        progress: 0.33,
      };
      return { repo, nearbyDevices: createFakeNearbyDevicesStore([device]) };
    },
  }),
};
