import { api } from './client';
import type { CorrectionsPageView, SetCorrectionsEnabledRequest } from './adminCorrectionsTypes';

export const adminCorrectionsApi = {
  get: (days = 90) => api.get<CorrectionsPageView>(`/api/admin/corrections?days=${days}`),
  // Where Export .zip downloads the export for a period (C5).
  exportUrl: (days: number) => `/api/admin/corrections/export?days=${days}`,
  setEnabled: (enabled: boolean) =>
    api.put<CorrectionsPageView>('/api/admin/corrections/settings', {
      enabled,
    } satisfies SetCorrectionsEnabledRequest),
};
