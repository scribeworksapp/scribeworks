// C5: people admin. GET /api/admin/people (Admin), pending first.
export type PersonState = 'pending' | 'approved' | 'rejected';

export type PersonRow = {
  id: string;
  name: string;
  email: string;
  photoUrl: string | null;
  state: PersonState;
  isAdmin: boolean;
  joinedLabel: string;
};

export type People = { rows: PersonRow[] };
