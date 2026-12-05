import type { Transcriber } from '../core/transcribe/Transcriber';
import { createFakeTranscriber } from '../core/transcribe/fakeTranscribe';

// TODO: replace with the on-device speech-to-text engine
export function createTranscriber(): Transcriber {
  return createFakeTranscriber();
}
