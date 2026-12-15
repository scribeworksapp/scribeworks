import { api } from './client';
import type { CorrectionsPageView, SetCorrectionsEnabledRequest } from './adminCorrectionsTypes';

// Where Export .zip downloads the export for a period (C5).
export const exportUrl = (days: number) => `/api/admin/corrections/export?days=${days}`;

export const adminCorrectionsApi = {
  get: (days = 90) => api.get<CorrectionsPageView>(`/api/admin/corrections?days=${days}`),
  setEnabled: (enabled: boolean) =>
    api.put<CorrectionsPageView>('/api/admin/corrections/settings', {
      enabled,
    } satisfies SetCorrectionsEnabledRequest),
};
