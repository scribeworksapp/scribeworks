import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p10-recording-speakers-clean'] as const;

const nav = { title: 'Design review: onboarding', back: true };

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // SCR-545: speakers done, the Clean version on show.
  'p10-recording-speakers-clean': scenario({
    screen: (s) => s.recordingAt1048,
    nav,
    seed: (s) => s.seedSpeakersClean,
  }),
};
