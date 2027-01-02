import { api } from './client';
import type { AdminFindingsView, FindingsView, SetFindingsEnabledRequest } from './findingsTypes';

const admin = '/api/admin/findings';

export const findingsApi = {
  get: () => api.get<FindingsView>('/api/findings'),
  // Admins only, from here on.
  getAdmin: () => api.get<AdminFindingsView>(admin),
  setEnabled: (enabled: boolean) =>
    api.put<AdminFindingsView>(admin, { enabled } satisfies SetFindingsEnabledRequest),
  // 204. The notice is gone for every admin.
  noticeSeen: () => api.post<void>(`${admin}/notice/seen`),
};
