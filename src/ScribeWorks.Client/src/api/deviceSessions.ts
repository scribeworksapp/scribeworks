import { api } from './client';
import type { DeviceCodeRequest, DeviceCodeResponse, DeviceSessions } from './deviceSessionsTypes';

// C4: the phone sign-in confirm (POST codes) and the Phones list (GET, DELETE).
export const createDeviceSessionCode = (request: DeviceCodeRequest) =>
  api.post<DeviceCodeResponse>('/api/auth/device-sessions/codes', request);

export const listDeviceSessions = () => api.get<DeviceSessions>('/api/auth/device-sessions');

export const revokeDeviceSession = (id: string) =>
  api.del<void>(`/api/auth/device-sessions/${encodeURIComponent(id)}`);
