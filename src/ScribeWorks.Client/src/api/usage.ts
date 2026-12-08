import { api } from './client';
import type { UsageView } from './usageTypes';

export const usageApi = {
  // month is yyyy-MM; leave it out for the current month.
  get: (month?: string) =>
    api.get<UsageView>(
      month ? `/api/settings/usage?month=${encodeURIComponent(month)}` : '/api/settings/usage',
    ),
  csvUrl: (month?: string) =>
    month
      ? `/api/settings/usage.csv?month=${encodeURIComponent(month)}`
      : '/api/settings/usage.csv',
};
