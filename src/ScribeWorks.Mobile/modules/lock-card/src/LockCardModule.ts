import { requireNativeModule } from 'expo';
import type { LockCardNative } from './LockCard.types';

let native: LockCardNative | undefined;

// Resolved on first use, so importing the app (and the Jest screen specs) doesn't need the native build.
export function lockCardNative(): LockCardNative {
  native ??= requireNativeModule<LockCardNative>('LockCard');
  return native;
}
