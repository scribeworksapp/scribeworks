// C4: device sign-in (phone <-> server).
export type DeviceRow = {
  id: string;
  deviceName: string;
  signedInLabel: string;
  lastUsedLabel: string;
  current: boolean;
};

// A phone in the Settings list: the signed-in row plus what the phone has sent (source labels in source order, and the
// count of recordings that are not deleted).
export type PhoneRow = DeviceRow & { sources: string[]; recordings: number };

// POST /api/auth/device-sessions/codes
export type DeviceCodeRequest = { challenge: string; state: string; deviceName: string };
export type DeviceCodeResponse = { openAppUrl: string };

// GET /api/auth/device-sessions
export type DeviceSessions = { devices: PhoneRow[] };
