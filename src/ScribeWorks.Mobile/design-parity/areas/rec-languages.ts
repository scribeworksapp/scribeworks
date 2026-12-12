import { scenario } from './lazy';
import type { Scenario } from '../scenario';

// A1: the transcript of a recording heard in English and Thai, with the languages in the header and a tag on each Thai
// line. A2: its Details sheet, with the spans as a bar and the shares.
export const names = [
  'a1-transcript-with-language-tags',
  'a2-details-which-languages-when',
] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'a1-transcript-with-language-tags': scenario({
    screen: (s) => s.recordingScreen,
    seed: (s) => s.seedMixedRecordingOnPhone,
    nav: { title: 'Supplier call, Bangkok', back: true },
  }),
  'a2-details-which-languages-when': scenario({
    screen: (s) => s.recordingScreen,
    seed: (s) => s.seedMixedRecording,
    after: (s) => s.openDetails,
    nav: { title: 'Supplier call, Bangkok', back: true },
    sheet: { ready: 'Heard: English' },
  }),
};
