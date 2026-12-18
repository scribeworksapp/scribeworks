import { scenario } from '../lazy';
import type { Scenario } from '../../scenario';

export const names = ['sx-list'] as const;

// P5: the recordings list with a row the server is transcribing.
// TODO: each name draws today's screen until its task draws the mock-up's; that task edits this file only.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'sx-list': scenario({
    screen: (s) => s.recordingsAt1048,
    tabBar: 'recordings',
    seed: (s) => s.seedServerRecordings,
  }),
};
