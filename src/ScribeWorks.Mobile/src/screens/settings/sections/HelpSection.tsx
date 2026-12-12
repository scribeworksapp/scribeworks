import type { SearchEntry, SectionModule } from '../../../settings/types';

// TODO: draw Guides, Send feedback and Open-source licences.
export function HelpSection() {
  return null;
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'help.guides',
    title: 'Guides',
    description: 'docs.scribeworks.app',
    keywords: ['docs', 'documentation', 'help', 'how to'],
  },
  {
    rowId: 'help.feedback',
    title: 'Send feedback',
    description: "With this phone's app version attached",
    keywords: ['bug', 'issue', 'report', 'contact'],
  },
  {
    rowId: 'help.licences',
    title: 'Open-source licences',
    keywords: ['licenses', 'legal', 'mit'],
  },
];

export const section: SectionModule = { Component: HelpSection, search };
