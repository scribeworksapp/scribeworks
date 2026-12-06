import { api } from './client';
import type { CreateInvitesRequest, InviteLink, InvitesCreated } from './adminInvitesTypes';

const base = (id: string) => `/api/admin/invites/${encodeURIComponent(id)}`;

export const createInvites = (request: CreateInvitesRequest) =>
  api.post<InvitesCreated>('/api/admin/invites', request);

// A new token; the old link stops working.
export const reissueInviteLink = (id: string) => api.post<InviteLink>(`${base(id)}/link`);

export const cancelInvite = (id: string) => api.del<void>(base(id));
