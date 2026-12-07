import type { SpeakerEngine } from '../core/speakers/SpeakerEngine';
import { createNativeDiarizer } from '../speakers/nativeDiarizer';
import { createNativeEmbedder } from '../speakers/nativeEmbedder';

export function createSpeakerEngine(): SpeakerEngine {
  return { diarizer: createNativeDiarizer(), embedder: createNativeEmbedder };
}
