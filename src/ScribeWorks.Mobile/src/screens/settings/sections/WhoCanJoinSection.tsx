import type { SearchEntry, SectionModule } from '../../../settings/types';

// TODO: draw the sign-up choices and the allowed domains for admins.
export function WhoCanJoinSection() {
  return null;
}

// TODO: show this section to admins when the server signs in with Google.
const useVisible = () => false;

const search: readonly SearchEntry[] = [
  {
    rowId: 'who-can-join.approve',
    title: 'People you approve',
    description:
      'Anyone at an allowed domain can sign in with Google, then waits until you approve them',
    keywords: ['sign-up', 'join', 'google', 'approval'],
  },
  {
    rowId: 'who-can-join.invite',
    title: 'Only people you invite',
    description: 'Send invites from People in the web app',
    keywords: ['sign-up', 'join', 'invite only'],
  },
  {
    rowId: 'who-can-join.domains',
    title: 'Allowed domains',
    description: 'From your own address',
    keywords: ['domain', 'email', 'sign-up'],
  },
];

export const section: SectionModule = { Component: WhoCanJoinSection, search, useVisible };
