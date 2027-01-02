import { counted } from '../findings/track';
import { api } from './client';
import type {
  EditSummaryRequest,
  SummariseRequest,
  SummaryCard,
  SummaryDownloadFormat,
  SummaryVersions,
} from './summaryTypes';

const base = (recordingId: string) => `/api/recordings/${encodeURIComponent(recordingId)}/summary`;

export const summaryApi = {
  get: (recordingId: string) => api.get<SummaryCard>(base(recordingId)),
  // Summarise now, regenerate (templateId set to change it), or take a Detect choice.
  summarise: (recordingId: string, request: SummariseRequest = {}) =>
    counted('summary.requested', api.post<SummaryCard>(base(recordingId), request)),
  edit: (recordingId: string, markdown: string) =>
    api.put<SummaryCard>(base(recordingId), { markdown } satisfies EditSummaryRequest),
  versions: (recordingId: string) => api.get<SummaryVersions>(`${base(recordingId)}/versions`),
  restore: (recordingId: string, number: number) =>
    api.post<SummaryCard>(`${base(recordingId)}/versions/${number}/restore`),
  // Hides the suggested title for good; the card comes back.
  dismissTitleSuggestion: (recordingId: string) =>
    api.post<SummaryCard>(`${base(recordingId)}/title-suggestion/dismiss`),
  downloadUrl: (recordingId: string, format: SummaryDownloadFormat) =>
    `${base(recordingId)}/download?format=${format}`,
};
