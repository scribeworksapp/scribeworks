import { api } from './client';
import type { RecordingsPage } from './recordingsTypes';

// GET /api/recordings?q=&source= (empty parameters are left out)
export function getRecordings(q: string, source: string): Promise<RecordingsPage> {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (source) params.set('source', source);
  const query = params.toString();
  return api.get<RecordingsPage>(query ? `/api/recordings?${query}` : '/api/recordings');
}
