import type { DownloadedFiles } from '../transcribe/ModelStore';
import type { Diarizer } from './Diarizer';
import type { Embedder } from './Embedder';

export interface SpeakerEngine {
  diarizer: Diarizer;
  /** Made per model set. */
  embedder(models: DownloadedFiles): Embedder;
}
