import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p2-recordings',
  'p2-recordings-search',
  'p14-recordings-lock-screen-tag',
  'p13-shared-recording',
  'p2-recordings-scr1133',
  'p2-recordings-named',
] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p2-recordings': scenario({
    // The mock-ups' clock: 10:48 on their day.
    screen: (s) => s.recordingsAt1048,
    seed: (s) => s.seedHome,
    tabBar: 'recordings',
  }),
  // The search field open with a query, together with the All chip.
  'p2-recordings-search': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => s.seedHome,
    after: (s) => s.searchForCall,
    tabBar: 'recordings',
  }),
  'p14-recordings-lock-screen-tag': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => s.seedLockScreenTag,
    tabBar: 'recordings',
  }),
  'p13-shared-recording': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => s.seedSharedList,
    tabBar: 'recordings',
  }),
  // The mock-up's list (P2) with its tab bar, at font scale 1.0 and 1.3 (D19).
  'p2-recordings-scr1133': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => async () => {
      const services = await s.seedHome();
      // Two older recordings, so the list has the mock-up's nine and its EARLIER group.
      for (const [title, source, kind, at, ms, id] of [
        ['Weekly planning', 'Recorder', 'plaud', '2026-11-28T10:00:00+07:00', 2050000, 'g'],
        ['1:1 with Sam', 'Phone mic', 'mic', '2026-11-27T15:30:00+07:00', 1682000, 'h'],
      ] as const) {
        const { recording } = await services.repo!.add(s.row(title, kind, source, at, ms, id));
        await services.repo!.update(recording.id, { stage: 'uploaded' });
      }
      return services;
    },
    tabBar: 'recordings',
    fontScale13: true,
  }),
  // Names from the summaries (SCR-1604): long ones take a second line, a recording nobody named keeps its automatic name,
  // and an earlier row says its date.
  'p2-recordings-named': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => async () => {
      const [{ createMemoryRepo }, { createFakeModelStore }] = await Promise.all([
        import('../../src/core/recordings/memoryRepo'),
        import('../../src/core/transcribe/fakeTranscribe'),
      ]);
      const repo = createMemoryRepo();
      for (const [title, at, ms, stage] of [
        ['Phone mic · 5 Dec 10:39', '2026-12-05T10:39:00+07:00', 7000, 'transcribing'],
        [
          'Launch dates for the new planning board',
          '2026-12-02T11:32:00+07:00',
          1055000,
          'uploaded',
        ],
        ['Search index schema change', '2026-12-01T16:02:00+07:00', 1129000, 'uploaded'],
        ['Phone mic · 1 Dec 14:07', '2026-12-01T14:07:00+07:00', 1194000, 'uploaded'],
        [
          'Dependency upgrades, lint rules, and audio import follow-ups',
          '2026-11-28T10:05:00+07:00',
          4898000,
          'uploaded',
        ],
        [
          'Supplier call about the onboarding checklist, open contract questions and next steps',
          '2026-11-27T16:01:00+07:00',
          1298000,
          'waiting_network',
        ],
      ] as const) {
        const { recording } = await repo.add(s.row(title, 'mic', 'Phone mic', at, ms, at));
        await repo.update(recording.id, { stage, progress: 0.5 });
      }
      return { repo, models: createFakeModelStore() };
    },
    tabBar: 'recordings',
    fontScale13: true,
  }),
};
