import { api } from './client';
import type { ActivityPage, AgentsView } from './agentsTypes';

export const agentsApi = {
  get: () => api.get<AgentsView>('/api/agents'),
  // 204. 404 not_found for an unknown id or another person's.
  revoke: (id: string) => api.del<void>(`/api/agents/${encodeURIComponent(id)}`),
  // Admin only. Answers with the same view as get.
  setEnabled: (enabled: boolean) => api.put<AgentsView>('/api/admin/agents', { enabled }),
  activity: (agent?: string, before?: string) => {
    const query = new URLSearchParams();
    if (agent) query.set('agent', agent);
    if (before) query.set('before', before);
    const text = query.toString();
    return api.get<ActivityPage>(`/api/agents/activity${text ? `?${text}` : ''}`);
  },
};
