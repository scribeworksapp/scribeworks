import { api } from './client';
import type { RecordingPage, TranscriptFormat } from './recordingsTypes';
import type { RecordingWebhooks, SendToWebhooksRequest } from './webhooksTypes';

const base = (id: string) => `/api/recordings/${encodeURIComponent(id)}`;

export const recordingApi = {
  get: (id: string) => api.get<RecordingPage>(base(id)),
  rename: (id: string, title: string) => api.patch<RecordingPage>(base(id), { title }),
  remove: (id: string) => api.del<void>(base(id)),
  setSendToWebhooks: (id: string, send: boolean) =>
    api.put<RecordingWebhooks>(`${base(id)}/webhooks`, { send } satisfies SendToWebhooksRequest),
  audioDownloadUrl: (id: string) => `${base(id)}/audio?download=1`,
  transcriptUrl: (id: string, format: TranscriptFormat) =>
    `${base(id)}/transcript?format=${format}`,
};
