import type { AudioDecoder, PcmChunk } from './AudioDecoder';

// One second of silence per call, whatever the uri.
export function createFakeAudioDecoder(): AudioDecoder {
  return {
    decode: async function* (): AsyncGenerator<PcmChunk> {
      yield { startMs: 0, samples: new Float32Array(16_000) };
    },
  };
}
