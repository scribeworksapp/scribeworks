import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p2-recordings',
  'p2-recordings-search',
  'p14-recordings-lock-screen-tag',
  'p13-shared-recording',
] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p2-recordings': scenario({
    // The mock-ups' clock: 10:48 on their day.
    screen: (s) => s.recordingsAt1048,
    seed: (s) => s.seedHome,
  }),
  // The search field open with a query, together with the All chip.
  'p2-recordings-search': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => s.seedHome,
    after: (s) => s.searchForCall,
  }),
  'p14-recordings-lock-screen-tag': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => s.seedLockScreenTag,
  }),
  'p13-shared-recording': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => s.seedSharedList,
  }),
};
