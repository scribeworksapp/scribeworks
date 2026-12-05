import type { AudioDecoder } from '../core/audio/AudioDecoder';
import { createFakeAudioDecoder } from '../core/audio/fakeAudioDecoder';

// TODO: replace with the native audio decoder module
export function createDecoder(): AudioDecoder {
  return createFakeAudioDecoder();
}
