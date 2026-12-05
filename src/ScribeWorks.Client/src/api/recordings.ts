import { api } from './client';
import type { RecordingsPage, SummaryFilter } from './recordingsTypes';

// GET /api/recordings?q=&source=&summary= (empty parameters are left out)
export function getRecordings(
  q: string,
  source: string,
  summary: SummaryFilter = '',
): Promise<RecordingsPage> {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (source) params.set('source', source);
  if (summary) params.set('summary', summary);
  const query = params.toString();
  return api.get<RecordingsPage>(query ? `/api/recordings?${query}` : '/api/recordings');
}
