import { harness } from '../harnessState';
import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p9-shared', 'p9-shared-in-scr1133', 'p13-shared-recording-scr1133'] as const;

// The mock-up's P9: a WhatsApp voice note shared in, with the nav bar's title.
const sharedFile = scenario({
  screen: (s) => s.SharedScreen,
  seed: () => async () => {
    harness.shared = {
      files: [
        {
          path: 'file:///shared/PTT-20261202-WA0007.opus',
          fileName: 'PTT-20261202-WA0007.opus',
          mimeType: 'audio/ogg',
        },
      ],
    };
    return {};
  },
  nav: { title: 'Add to ScribeWorks', back: true },
});

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p9-shared': sharedFile,
  'p9-shared-in-scr1133': sharedFile,
  // P13 draws the recording lane's tabs, transcript and summary, so REC-parity takes its baseline: no PNG here.
  'p13-shared-recording-scr1133': scenario({
    screen: (s) => s.SharedRecordingScreen,
    seed: (s) => s.seedSharedSummary,
    nav: { title: 'Shared recording', back: true },
  }),
};
