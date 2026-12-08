import type { ModelFiles } from '../transcribe/ModelStore';
import type { Diarizer } from './Diarizer';
import type { Embedder } from './Embedder';

export interface SpeakerEngine {
  diarizer: Diarizer;
  /** Made per model set. */
  embedder(models: ModelFiles): Embedder;
}
