import { scenario } from '../lazy';
import type { Scenario } from '../../scenario';

export const names = ['sx-settings-off', 'sx-settings-on'] as const;

// P1–P2 and S1: Settings › Languages & transcription with server transcription off and on.
// TODO: each name draws today's screen until its task draws the mock-up's; that task edits this file only.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'sx-settings-off': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    nav: { title: 'Languages & transcription', back: true },
    seed: (s) => s.seedServerTranscriptionOff,
  }),
  'sx-settings-on': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    nav: { title: 'Languages & transcription', back: true },
    seed: (s) => s.seedServerTranscriptionOn,
  }),
};
