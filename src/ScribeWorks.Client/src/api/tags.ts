import { counted } from '../findings/track';
import { api } from './client';
import type { TagInput, TagRow, TagsPage } from './tagsTypes';

const base = '/api/tags';

const onRecording = (recordingId: string, tagId: string) =>
  `/api/recordings/${encodeURIComponent(recordingId)}/tags/${encodeURIComponent(tagId)}`;

export const tagsApi = {
  list: () => api.get<TagsPage>(base),
  add: (input: TagInput) => api.post<TagRow>(base, input),
  update: (id: string, input: TagInput) =>
    api.put<TagRow>(`${base}/${encodeURIComponent(id)}`, input),
  remove: (id: string) => api.del<void>(`${base}/${encodeURIComponent(id)}`),
  putOn: (recordingId: string, tagId: string) =>
    counted('recording.tagged', api.put<void>(onRecording(recordingId, tagId), undefined)),
  takeOff: (recordingId: string, tagId: string) => api.del<void>(onRecording(recordingId, tagId)),
};
