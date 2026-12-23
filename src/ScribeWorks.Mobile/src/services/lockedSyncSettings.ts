import { createFileLockedSyncSettingsPort } from '../lockedSync/fileLockedSyncSettings';
import {
  createStoredLockedSyncSettings,
  type StoredLockedSyncSettings,
} from '../lockedSync/storedLockedSyncSettings';

export function createLockedSyncSettings(): StoredLockedSyncSettings {
  return createStoredLockedSyncSettings(createFileLockedSyncSettingsPort());
}
