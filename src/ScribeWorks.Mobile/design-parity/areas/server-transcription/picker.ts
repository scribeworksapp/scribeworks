import { scenario } from '../lazy';
import type { Scenario } from '../../scenario';

export const names = ['sx-picker'] as const;

// P3–P4: the model sheet and the cloud consent sheet, opened from the same group.
// TODO: each name draws today's screen until its task draws the mock-up's; that task edits this file only.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'sx-picker': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    nav: { title: 'Languages & transcription', back: true },
    seed: (s) => s.seedServerTranscriptionOn,
  }),
};
