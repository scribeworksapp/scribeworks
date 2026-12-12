import type { SearchEntry, SectionModule } from '../../../settings/types';

// TODO: draw the app version and build.
export function AboutAppSection() {
  return null;
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'about-app.version',
    title: 'Version',
    keywords: ['build', 'app version', 'update'],
  },
];

export const section: SectionModule = { Component: AboutAppSection, search };
