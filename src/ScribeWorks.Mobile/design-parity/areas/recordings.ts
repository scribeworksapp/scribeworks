import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p2-recordings',
  'p2-recordings-search',
  'p14-recordings-lock-screen-tag',
  'p13-shared-recording',
  'p2-recordings-scr1133',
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
};
