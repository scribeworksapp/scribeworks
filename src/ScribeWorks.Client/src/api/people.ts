import { api } from './client';
import type { People } from './peopleTypes';

// C5: people admin. Admin only.
export const listPeople = () => api.get<People>('/api/admin/people');
export const approvePerson = (id: string) => api.post<void>(`/api/admin/people/${id}/approve`);
export const rejectPerson = (id: string) => api.post<void>(`/api/admin/people/${id}/reject`);
