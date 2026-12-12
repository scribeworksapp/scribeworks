import type { SearchEntry, SectionModule } from '../../../settings/types';

// TODO: draw Run setup again and Finish setting up.
export function SetupSection() {
  return null;
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'setup.run-again',
    title: 'Run setup again',
    description: 'The 5 core steps, with your current choices',
    keywords: ['wizard', 'first run', 'onboarding'],
  },
  {
    rowId: 'setup.finish',
    title: 'Finish setting up',
    description: 'Brings back the card on Recordings',
    keywords: ['card', 'optional steps', 'wizard'],
  },
];

export const section: SectionModule = { Component: SetupSection, search };
