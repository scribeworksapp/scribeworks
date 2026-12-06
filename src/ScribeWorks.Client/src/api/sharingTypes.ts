// C5: sharing a recording. The owner's view of who can open it.
export type LinkScope = 'people' | 'server';

export type SharedPerson = {
  userId: string;
  name: string;
  email: string;
  photoUrl: string | null;
  level: 'view';
  addedLabel: string;
  openedLabel: string | null;
};

// GET /api/recordings/{id}/sharing, and the 200 of every change below. Anyone but the owner gets 404.
export type Sharing = {
  linkScope: LinkScope;
  publicLinksEnabled: boolean;
  url: string;
  people: SharedPerson[];
};

// POST /api/recordings/{id}/sharing/people. 400 invalid_person.
export type AddPeopleRequest = { userIds: string[] };

// PUT /api/recordings/{id}/sharing/link. "public" is 400 public_links_off, so it is not a TS value.
export type SetLinkScopeRequest = { scope: LinkScope };

export type PersonHit = { userId: string; name: string; email: string; photoUrl: string | null };

// GET /api/people?q= (any approved member): at most 10, [] under 2 characters.
export type PeopleSearch = { people: PersonHit[] };
