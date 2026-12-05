import { requireNativeModule } from 'expo';
import type { AudioDecodeNative } from './AudioDecode.types';

let native: AudioDecodeNative | undefined;

// Resolved on first use, so importing the app (and the Jest screen specs) doesn't need the native build.
export function audioDecodeNative(): AudioDecodeNative {
  native ??= requireNativeModule<AudioDecodeNative>('AudioDecode');
  return native;
}
