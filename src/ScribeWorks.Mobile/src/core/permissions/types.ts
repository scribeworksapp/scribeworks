// The three permissions the wizard and Settings ask for (K5).
export type PermissionId = 'microphone' | 'notifications' | 'background';

// allowed: on. ask: the system can still prompt. denied: the system won't ask again, so only its settings page helps.
// unsupported: this phone has no such permission.
export type PermissionState = 'allowed' | 'ask' | 'denied' | 'unsupported';

export interface Permissions {
  state(id: PermissionId): Promise<PermissionState>;
  // Prompts the system when it can, then returns the new state.
  request(id: PermissionId): Promise<PermissionState>;
  openSettings(id: PermissionId): Promise<void>;
}
