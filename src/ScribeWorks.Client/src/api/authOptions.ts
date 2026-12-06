import { api } from './client';
import type { AuthOptions } from './authOptionsTypes';

export const getAuthOptions = () => api.get<AuthOptions>('/api/auth/options');
