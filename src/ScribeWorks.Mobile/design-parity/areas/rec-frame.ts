import { scenario } from './lazy';
import type { Scenario } from '../scenario';

// The recording page's frame (P4a, P4g). REC-frame committed first baselines; REC-parity retakes them once every recording-page task has merged (D18).
export const names = ['p4a-first-frame', 'p4g-font-size-1-3'] as const;

const title = 'Design review: onboarding';

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // The first frame of the push: the row's preview is in the route params and the repo has not answered yet.
  'p4a-first-frame': scenario({
    screen: (s) => s.recordingAt1048,
    seed: (s) => async () => {
      const { harness } = await import('../harnessState');
      const { repo } = await s.seedRecording();
      if (!repo) throw new Error('seedRecording returned no repo');
      harness.params = {
        id: 'r1',
        title,
        when: 'Today 10:02',
        duration: '42:18',
        sourceKind: 'plaud',
        sourceName: 'Recorder',
        stage: 'uploaded',
      };
      return { repo: { ...repo, get: () => new Promise(() => undefined) } };
    },
    nav: { title, back: true },
  }),
  // P4 at a phone font scale of 1.3: chrome holds at 1.2, the transcript grows.
  'p4g-font-size-1-3': scenario({
    screen: (s) => s.recordingAt1048,
    seed: (s) => s.seedRecording,
    nav: { title, back: true },
    fontScale13: true,
  }),
};
