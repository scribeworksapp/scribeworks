import type { LockedSyncSettings } from '../core/lockedSync/LockedSyncSettings';
import { createFileLockedSyncSettingsPort } from '../lockedSync/fileLockedSyncSettings';
import { createStoredLockedSyncSettings } from '../lockedSync/storedLockedSyncSettings';

export function createLockedSyncSettings(): LockedSyncSettings {
  return createStoredLockedSyncSettings(createFileLockedSyncSettingsPort());
}
