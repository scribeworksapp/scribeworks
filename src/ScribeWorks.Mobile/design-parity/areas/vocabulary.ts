import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p11-vocabulary'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p11-vocabulary': scenario({
    screen: (s) => s.VocabularyScreen,
    seed: (s) => s.seedSignedInWithVocabulary,
  }),
};
