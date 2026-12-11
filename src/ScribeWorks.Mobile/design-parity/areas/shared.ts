import { harness } from '../harnessState';
import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p9-shared'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p9-shared': scenario({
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
  }),
};
