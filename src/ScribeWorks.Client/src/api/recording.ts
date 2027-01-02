import { counted } from '../findings/track';
import { api } from './client';
import type { TranscriptVersion } from './cleanupTypes';
import type { RecordingPage, TranscriptFormat } from './recordingsTypes';
import type { RecordingWebhooks, SendToWebhooksRequest } from './webhooksTypes';

const base = (id: string) => `/api/recordings/${encodeURIComponent(id)}`;

export const recordingApi = {
  get: (id: string) => api.get<RecordingPage>(base(id)),
  rename: (id: string, title: string) =>
    counted('recording.renamed', api.patch<RecordingPage>(base(id), { title })),
  remove: (id: string) => api.del<void>(base(id)),
  // A viewer's "Remove from my list". 204; the owner or a stranger gets 404.
  hide: (id: string) => api.post<void>(`${base(id)}/hide`),
  setSendToWebhooks: (id: string, send: boolean) =>
    api.put<RecordingWebhooks>(`${base(id)}/webhooks`, { send } satisfies SendToWebhooksRequest),
  audioDownloadUrl: (id: string) => `${base(id)}/audio?download=1`,
  transcriptUrl: (id: string, format: TranscriptFormat, version: TranscriptVersion = 'raw') =>
    `${base(id)}/transcript?format=${format}${version === 'raw' ? '' : `&version=${version}`}`,
};
