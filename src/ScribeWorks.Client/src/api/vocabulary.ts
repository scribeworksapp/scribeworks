import { counted } from '../findings/track';
import { api } from './client';
import type {
  AddTermRequest,
  AddTermResult,
  Affected,
  ImportPreview,
  ImportRequest,
  ImportResult,
  RecleanResult,
  TermRow,
  UpdateTermRequest,
  VocabularyList,
  VocabularyPage,
} from './vocabularyTypes';

const base = '/api/vocabulary';

export const vocabularyApi = {
  list: (list: VocabularyList, q = '', skip = 0) => {
    const query = new URLSearchParams({ list });
    if (q !== '') query.set('q', q);
    if (skip > 0) query.set('skip', String(skip));
    return api.get<VocabularyPage>(`${base}?${query}`);
  },
  add: (request: AddTermRequest) =>
    counted('vocabulary.added', api.post<AddTermResult>(base, request)),
  update: (id: string, request: UpdateTermRequest) =>
    api.put<TermRow>(`${base}/${encodeURIComponent(id)}`, request),
  remove: (id: string) => api.del<void>(`${base}/${encodeURIComponent(id)}`),
  // The recordings whose raw text has any of these forms, other than the excluded one.
  affected: (heard: string[], exclude?: string) => {
    const query = new URLSearchParams();
    for (const form of heard) query.append('heard', form);
    if (exclude) query.set('exclude', exclude);
    return api.get<Affected>(`${base}/affected?${query}`);
  },
  reclean: (recordingIds: string[]) => api.post<RecleanResult>(`${base}/reclean`, { recordingIds }),
  importPreview: (request: ImportRequest) =>
    api.post<ImportPreview>(`${base}/import/preview`, request),
  import: (request: ImportRequest) => api.post<ImportResult>(`${base}/import`, request),
  exportUrl: (list: VocabularyList) => `${base}/export?list=${list}`,
};
