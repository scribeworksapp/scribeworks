export interface LockedSyncSettingsValue {
  transcribeWhileLocked: boolean;
  onlyWhileCharging: boolean;
}

export const defaultLockedSyncSettings: LockedSyncSettingsValue = {
  transcribeWhileLocked: true,
  onlyWhileCharging: false,
};

export interface LockedSyncSettings {
  get(): LockedSyncSettingsValue;
  set(patch: Partial<LockedSyncSettingsValue>): Promise<void>;
  subscribe(listener: () => void): () => void;
}
