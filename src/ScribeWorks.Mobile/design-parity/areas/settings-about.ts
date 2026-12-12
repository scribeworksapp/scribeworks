import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['g5-about-help', 'm12-speech-model-credits'] as const;

// A phone that ran the wizard, finished the core steps and dismissed the Finish setting up card: four optional steps are
// still left, so Settings offers the card back.
async function seedDismissedCard() {
  const { seedSignedIn } = await import('../seeds');
  const { createFakeSetupStore } = await import('../../src/core/setup/fakeSetupStore');
  return {
    ...(await seedSignedIn()),
    setup: createFakeSetupStore({
      steps: {
        welcome: 'done',
        languages: 'done',
        permissions: 'done',
        upload: 'done',
        done: 'done',
      },
      cardDismissed: true,
    }),
  };
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // G5: About & help, with Run setup again and Finish setting up (4 left).
  'g5-about-help': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'about' },
    seed: () => seedDismissedCard,
    nav: { title: 'About & help', back: true },
  }),
  // M12: the same page with the Speech model credits row under the licences row.
  'm12-speech-model-credits': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'about' },
    seed: () => seedDismissedCard,
    nav: { title: 'About & help', back: true },
  }),
};
