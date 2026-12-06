import type { PersonRole } from './peopleTypes';

// C2: GET /api/invites/{token} (anonymous). 404 invite_not_found; 410 invite_used | invite_expired.
export type InviteLookup = {
  email: string;
  role: PersonRole;
  invitedByName: string;
  expiresLabel: string;
};
