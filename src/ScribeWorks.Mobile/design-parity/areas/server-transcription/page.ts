import { scenario } from '../lazy';
import type { Scenario } from '../../scenario';

export const names = ['sx-page'] as const;

// P6–P7 and S2–S5: a recording page while the server transcribes it, or failed.
// TODO: each name draws today's screen until its task draws the mock-up's; that task edits this file only.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'sx-page': scenario({
    screen: (s) => s.recordingAt1048,
    nav: { title: 'Design review: onboarding', back: true },
    seed: (s) => s.seedServerRecordingPage,
  }),
};
