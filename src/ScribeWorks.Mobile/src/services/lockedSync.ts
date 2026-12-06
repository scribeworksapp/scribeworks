import { lockedSyncNative, type LockedSyncNative } from '../../modules/lock-card';

export function createLockedSync(): LockedSyncNative {
  return lockedSyncNative();
}
