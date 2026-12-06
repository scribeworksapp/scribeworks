import { api } from './client';
import type { CleanupSettings, SaveCleanupSettingsRequest } from './cleanupSettingsTypes';

const base = '/api/settings/cleanup';

export const cleanupSettingsApi = {
  get: () => api.get<CleanupSettings>(base),
  save: (request: SaveCleanupSettingsRequest) => api.put<CleanupSettings>(base, request),
};
