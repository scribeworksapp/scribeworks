import { scenario } from './lazy';
import type { Scenario } from '../scenario';

// The recording menu sheet (S1) on a recording with a summary. No baseline here: REC-parity takes it with the page.
export const names = ['s1-recording-menu'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  's1-recording-menu': scenario({
    screen: (s) => s.recordingScreen,
    seed: (s) => s.seedSummaryReady,
    after: (s) => s.openMenu,
    // The ⋯ button is drawn by the harness nav bar from the screen's headerRight.
    nav: { title: 'Design review: onboarding', back: true },
    sheet: { ready: 'Delete recording' },
  }),
};
