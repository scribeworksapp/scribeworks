import { counted } from '../findings/track';
import { api } from './client';
import type { LinkScope, PeopleSearch, Sharing } from './sharingTypes';

const base = (recordingId: string) => `/api/recordings/${encodeURIComponent(recordingId)}/sharing`;

export const sharingApi = {
  get: (recordingId: string) => api.get<Sharing>(base(recordingId)),
  addPeople: (recordingId: string, userIds: string[]) =>
    counted('recording.shared', api.post<Sharing>(`${base(recordingId)}/people`, { userIds }), {
      with: 'people',
    }),
  removePerson: (recordingId: string, userId: string) =>
    api.del<Sharing>(`${base(recordingId)}/people/${encodeURIComponent(userId)}`),
  setLinkScope: (recordingId: string, scope: LinkScope) => {
    const saved = api.put<Sharing>(`${base(recordingId)}/link`, { scope });
    return scope === 'server' ? counted('recording.shared', saved, { with: 'server' }) : saved;
  },
  stop: (recordingId: string) => api.del<Sharing>(base(recordingId)),
};

export const searchPeople = (q: string) =>
  api.get<PeopleSearch>(`/api/people?q=${encodeURIComponent(q)}`);
