import { api } from './client';
import type { LinkScope, PeopleSearch, Sharing } from './sharingTypes';

const base = (recordingId: string) => `/api/recordings/${encodeURIComponent(recordingId)}/sharing`;

export const sharingApi = {
  get: (recordingId: string) => api.get<Sharing>(base(recordingId)),
  addPeople: (recordingId: string, userIds: string[]) =>
    api.post<Sharing>(`${base(recordingId)}/people`, { userIds }),
  removePerson: (recordingId: string, userId: string) =>
    api.del<Sharing>(`${base(recordingId)}/people/${encodeURIComponent(userId)}`),
  setLinkScope: (recordingId: string, scope: LinkScope) =>
    api.put<Sharing>(`${base(recordingId)}/link`, { scope }),
  stop: (recordingId: string) => api.del<Sharing>(base(recordingId)),
};

export const searchPeople = (q: string) =>
  api.get<PeopleSearch>(`/api/people?q=${encodeURIComponent(q)}`);
