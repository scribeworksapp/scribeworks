import { api } from './client';
import type { People, PersonRole } from './peopleTypes';

// C3: people admin. Admin only. Enable is approve; Disable is reject.
export const listPeople = () => api.get<People>('/api/admin/people');
export const approvePerson = (id: string) => api.post<void>(`/api/admin/people/${id}/approve`);
export const rejectPerson = (id: string) => api.post<void>(`/api/admin/people/${id}/reject`);
export const setPersonRole = (id: string, role: PersonRole) =>
  api.put<void>(`/api/admin/people/${encodeURIComponent(id)}/role`, { role });
