import { requireNativeModule } from 'expo';
import type { LockedSyncNative } from './LockedSync.types';

let native: LockedSyncNative | undefined;

// Resolved on first use, so importing the app (and the Jest screen specs) doesn't need the native build.
export function lockedSyncNative(): LockedSyncNative {
  native ??= requireNativeModule<LockedSyncNative>('LockedSync');
  return native;
}
