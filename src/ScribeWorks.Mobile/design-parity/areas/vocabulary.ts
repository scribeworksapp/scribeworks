import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p11-vocabulary', 'p7-vocabulary-scr1133', 's3-term-edit'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p11-vocabulary': scenario({
    screen: (s) => s.VocabularyScreen,
    seed: (s) => s.seedSignedInWithVocabulary,
  }),
  // P7 of design/scr-1133-phone-density: the list under the nav bar, with + in the bar.
  'p7-vocabulary-scr1133': scenario({
    screen: (s) => s.VocabularyScreen,
    seed: (s) => s.seedSignedInWithVocabulary,
    nav: { title: 'Vocabulary', back: true },
  }),
  // S3: the add-a-word sheet over the list (the keyboard itself is a device check).
  's3-term-edit': scenario({
    screen: (s) => s.VocabularyScreen,
    seed: (s) => s.seedSignedInWithVocabulary,
    nav: { title: 'Vocabulary', back: true },
    sheet: {
      open: (page) => page.getByRole('button', { name: 'Add a word', exact: true }).click(),
      ready: 'Heard as, separated by commas',
    },
  }),
};
