import { api } from './client';
import type {
  BackfillRequest,
  BackfillStatus,
  SaveMineRequest,
  SaveSummarySettingsRequest,
  SummarySettings,
  TestConnectionRequest,
  TestConnectionResult,
} from './summarySettingsTypes';

const base = '/api/settings/summaries';

export const summarySettingsApi = {
  get: () => api.get<SummarySettings>(base),
  save: (request: SaveSummarySettingsRequest) => api.put<SummarySettings>(base, request),
  saveMine: (request: SaveMineRequest) => api.put<SummarySettings>(`${base}/mine`, request),
  test: (request: TestConnectionRequest) => api.post<TestConnectionResult>(`${base}/test`, request),
  backfill: (action: BackfillRequest['action']) =>
    api.post<BackfillStatus>(`${base}/backfill`, { action } satisfies BackfillRequest),
};
