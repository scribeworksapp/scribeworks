import { api } from './client';
import type { InviteLookup } from './inviteTypes';

// The anonymous lookup behind W7. The token goes in the path, encoded.
export const getInvite = (token: string) =>
  api.get<InviteLookup>(`/api/invites/${encodeURIComponent(token)}`);
