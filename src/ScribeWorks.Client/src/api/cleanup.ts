import { counted } from '../findings/track';
import { api } from './client';
import type { ChangesView, CleanupRequest, CleanupView } from './cleanupTypes';

const base = (recordingId: string) => `/api/recordings/${encodeURIComponent(recordingId)}/cleanup`;

export const cleanupApi = {
  get: (recordingId: string) => api.get<CleanupView>(base(recordingId)),
  // 404 when there is no clean text yet.
  changes: (recordingId: string) => api.get<ChangesView>(`${base(recordingId)}/changes`),
  // 202 with the view. A 409 means no AI model is set up on the server (the body has no code: read the status).
  run: (recordingId: string, request: CleanupRequest = {}) =>
    counted('cleanup.requested', api.post<CleanupView>(base(recordingId), request)),
};
