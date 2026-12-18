import { scenario } from '../lazy';
import type { Scenario } from '../../scenario';

export const names = ['sx-again'] as const;

// P8–P9: Transcribe again with the server as a choice.
// TODO: each name draws today's screen until its task draws the mock-up's; that task edits this file only.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'sx-again': scenario({
    screen: (s) => s.recordingAt1048,
    nav: { title: 'Design review: onboarding', back: true },
    seed: (s) => s.seedServerRecordingPage,
  }),
};
