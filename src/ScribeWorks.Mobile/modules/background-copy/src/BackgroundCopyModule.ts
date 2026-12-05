import { requireNativeModule } from 'expo';
import type { BackgroundCopyNative } from './BackgroundCopy.types';

let native: BackgroundCopyNative | undefined;

// Resolved on first use, so importing the app (and the Jest screen specs) doesn't need the native build.
export function backgroundCopyNative(): BackgroundCopyNative {
  native ??= requireNativeModule<BackgroundCopyNative>('BackgroundCopy');
  return native;
}
