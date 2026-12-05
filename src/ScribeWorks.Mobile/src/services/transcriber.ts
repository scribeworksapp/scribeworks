import type { Transcriber } from '../core/transcribe/Transcriber';
import { createSherpaDecoder } from '../speech/createSherpaDecoder';
import { createSherpaTranscriber } from '../transcribe/sherpaTranscriber';

export function createTranscriber(): Transcriber {
  return createSherpaTranscriber({ createDecoder: createSherpaDecoder });
}
