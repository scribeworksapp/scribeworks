import type { SearchEntry, SectionModule } from '../../../settings/types';

// TODO: draw the microphone, notifications and Android background permission rows, each with its state and an Allow button.
export function PermissionsSection() {
  return null;
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'permissions.microphone',
    title: 'Microphone',
    description: "To record. Only while you're recording.",
    keywords: ['permission', 'record', 'allow'],
  },
  {
    rowId: 'permissions.notifications',
    title: 'Notifications',
    description:
      'Shows a recording on the lock screen, and while transcribing when the phone is locked',
    keywords: ['permission', 'lock screen', 'allow'],
  },
  {
    rowId: 'permissions.background',
    title: 'Run in the background',
    description: 'So transcribing finishes while the phone is locked. Uses more battery.',
    keywords: ['permission', 'battery', 'android', 'allow'],
  },
];

export const section: SectionModule = { Component: PermissionsSection, search };
