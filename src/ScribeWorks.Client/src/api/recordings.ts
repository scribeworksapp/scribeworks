import { api } from './client';
import type { OwnerFilter, RecordingsPage } from './recordingsTypes';

// GET /api/recordings?q=&source=&owner= (empty parameters are left out; no owner means mine)
export function getRecordings(
  q: string,
  source: string,
  owner?: OwnerFilter,
): Promise<RecordingsPage> {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (source) params.set('source', source);
  if (owner) params.set('owner', owner);
  const query = params.toString();
  return api.get<RecordingsPage>(query ? `/api/recordings?${query}` : '/api/recordings');
}
