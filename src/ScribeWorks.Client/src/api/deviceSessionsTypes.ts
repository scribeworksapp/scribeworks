// C4: device sign-in (phone <-> server).
export type DeviceRow = {
  id: string;
  deviceName: string;
  signedInLabel: string;
  lastUsedLabel: string;
  current: boolean;
};

// POST /api/auth/device-sessions/codes
export type DeviceCodeRequest = { challenge: string; state: string; deviceName: string };
export type DeviceCodeResponse = { openAppUrl: string };

// GET /api/auth/device-sessions
export type DeviceSessions = { devices: DeviceRow[] };
