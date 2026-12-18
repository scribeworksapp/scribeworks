import { scenario } from '../lazy';
import type { Scenario } from '../../scenario';

export const names = ['sx-leaves'] as const;

// P10 and S6: what leaves the phone when the server or a cloud model transcribes.
// TODO: each name draws today's screen until its task draws the mock-up's; that task edits this file only.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'sx-leaves': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'processing' },
    nav: { title: 'Processing & upload', back: true },
    seed: (s) => s.seedServerTranscriptionOn,
  }),
};
