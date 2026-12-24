import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p1-summary-tags', 'p3-tags-no-summary'] as const;

// SCR-1605 P1 and P3: a recording's tags at the top of the Summary tab, read-only.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p1-summary-tags': scenario({
    screen: (s) => s.recordingScreen,
    nav: { title: 'Acme rollout: pilot moves to Monday', back: true },
    seed: (s) => s.seedSummaryTagged,
  }),
  'p3-tags-no-summary': scenario({
    screen: (s) => s.recordingScreen,
    nav: { title: 'Reminder: call the electrician', back: true },
    seed: (s) => s.seedTagsNoSummary,
    after: (s) => s.openSummaryTab,
  }),
};
