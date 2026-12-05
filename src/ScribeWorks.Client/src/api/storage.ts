import { api } from './client';
import type { Storage } from './recordingsTypes';

// GET /api/storage (C2). Admin only.
export const getStorage = () => api.get<Storage>('/api/storage');
