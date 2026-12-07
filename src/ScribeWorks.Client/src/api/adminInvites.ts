import { api } from './client';
import type { PersonRole } from './peopleTypes';
import type { CreateInvitesRequest, InviteLink, InvitesCreated } from './adminInvitesTypes';

const base = (id: string) => `/api/admin/invites/${encodeURIComponent(id)}`;

export const createInvites = (request: CreateInvitesRequest) =>
  api.post<InvitesCreated>('/api/admin/invites', request);

// A new token; the old link stops working.
export const reissueInviteLink = (id: string) => api.post<InviteLink>(`${base(id)}/link`);

export const cancelInvite = (id: string) => api.del<void>(base(id));

// C5: what the invite gives when it is accepted. 404 for an unknown or used invite, 403 for a non-admin, 400 for a bad role.
export const setInviteRole = (id: string, role: PersonRole) =>
  api.put<void>(`${base(id)}/role`, { role });
