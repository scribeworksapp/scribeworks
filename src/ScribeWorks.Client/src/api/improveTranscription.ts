import { api } from './client';
import type {
  ImproveTranscriptionView,
  SetImproveTranscriptionRequest,
} from './improveTranscriptionTypes';

export const improveTranscriptionApi = {
  get: () => api.get<ImproveTranscriptionView>('/api/settings/improve-transcription'),
  set: (joined: boolean) =>
    api.put<ImproveTranscriptionView>('/api/settings/improve-transcription', {
      joined,
    } satisfies SetImproveTranscriptionRequest),
};
