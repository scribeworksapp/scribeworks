import { api } from './client';
import type { OwnerFilter, RecordingsPage, SummaryFilter } from './recordingsTypes';

// GET /api/recordings?q=&source=&owner=&summary=&tag= (empty parameters are left out; no owner means mine; tag is a tag id)
export function getRecordings(
  q: string,
  source: string,
  owner?: OwnerFilter,
  summary: SummaryFilter = '',
  tag = '',
): Promise<RecordingsPage> {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (source) params.set('source', source);
  if (owner) params.set('owner', owner);
  if (summary) params.set('summary', summary);
  if (tag) params.set('tag', tag);
  const query = params.toString();
  return api.get<RecordingsPage>(query ? `/api/recordings?${query}` : '/api/recordings');
}
