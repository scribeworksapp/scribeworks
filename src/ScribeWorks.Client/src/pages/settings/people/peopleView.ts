import type { OpenInvite, People, PersonRow } from '../../../api/peopleTypes';

export type PeopleFilter = 'all' | 'waiting' | 'invited' | 'admins';

// One table row: a person, or an open invite that has not signed in yet.
export type TableRow =
  | { kind: 'person'; key: string; person: PersonRow }
  | { kind: 'invite'; key: string; invite: OpenInvite };

export const FILTERS: { id: PeopleFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'waiting', label: 'Waiting' },
  { id: 'invited', label: 'Invited' },
  { id: 'admins', label: 'Admins' },
];

// The order the server gives (waiting, active, disabled) with invites after the people.
export function tableRows(view: People): TableRow[] {
  return [
    ...view.people.map((person): TableRow => ({ kind: 'person', key: person.id, person })),
    ...view.invites.map((invite): TableRow => ({ kind: 'invite', key: invite.id, invite })),
  ];
}

export function visibleRows(rows: TableRow[], filter: PeopleFilter, query: string): TableRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => {
    const email = row.kind === 'person' ? row.person.email : row.invite.email;
    const name = row.kind === 'person' ? row.person.name : '';
    const inFilter =
      filter === 'all' ||
      (filter === 'invited' && row.kind === 'invite') ||
      (filter === 'waiting' && row.kind === 'person' && row.person.status === 'waiting') ||
      (filter === 'admins' && row.kind === 'person' && row.person.role === 'admin');
    return inFilter && (!needle || `${name} ${email}`.toLowerCase().includes(needle));
  });
}

export const LAST_ADMIN_MESSAGE = 'There has to be at least one admin.';

// The server's own words for the two 409s; anything else is shown as it came.
export function friendlyError(message: string): string {
  if (message === 'last_admin') return LAST_ADMIN_MESSAGE;
  if (message === 'cannot_reject_yourself') return 'You cannot reject or disable yourself.';
  return message;
}
