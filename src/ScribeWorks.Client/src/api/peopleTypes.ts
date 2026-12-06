import type { SignupMode } from './authOptionsTypes';

// C3: people admin v2. GET /api/admin/people (Admin): waiting, active, then disabled.
export type PersonRole = 'admin' | 'member';
export type PersonStatus = 'active' | 'waiting' | 'disabled';

export type PersonRow = {
  id: string;
  name: string;
  email: string;
  photoUrl: string | null;
  role: PersonRole;
  status: PersonStatus;
  recordings: number;
  joinedLabel: string;
  isYou: boolean;
};

export type OpenInvite = { id: string; email: string; role: PersonRole; expiresLabel: string };

export type People = {
  signup: { mode: SignupMode; allowedDomains: string[] };
  counts: { all: number; waiting: number; invited: number; admins: number };
  people: PersonRow[];
  invites: OpenInvite[];
};

// PUT /api/admin/people/{id}/role. 409 last_admin; 404 unknown id; 400 bad role.
export type SetRoleRequest = { role: PersonRole };
