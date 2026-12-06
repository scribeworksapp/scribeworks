import type { AudioDecoder, PcmChunk } from '../core/audio/AudioDecoder';
import { UnsupportedAudioError } from '../core/audio/AudioDecoder';
import type { AudioDecodeNative } from '../../modules/audio-decode/src/AudioDecode.types';
import { UNSUPPORTED_AUDIO_CODE } from '../../modules/audio-decode/src/AudioDecode.types';

// About 30 s of 16 kHz mono floats (1.9 MB) per pull, so memory stays flat for a 2-hour file.
export const CHUNK_MS = 30_000;

function toSamples(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Float32Array(bytes.buffer, 0, Math.floor(bytes.length / 4));
}

// Android DecodeSession.kt throws UnsupportedAudioException("No audio track in $uri"); matching its prefix here avoids a
// native change. iOS throws UnsupportedAudioException() with no reason, so it keeps the generic message.
export const NO_AUDIO_TRACK_PREFIX = 'No audio track';

function isUnsupported(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === UNSUPPORTED_AUDIO_CODE
  );
}

// C6 AudioDecoder over the native module: chunks of ~30 s from any offset, stopped by the signal.
export function createNativeAudioDecoder(native: AudioDecodeNative): AudioDecoder {
  return {
    decode: async function* (uri, { fromMs, signal }): AsyncGenerator<PcmChunk> {
      let id: string;
      try {
        id = await native.open(uri, fromMs);
      } catch (error) {
        if (isUnsupported(error)) {
          const message = (error as { message?: unknown }).message;
          if (typeof message === 'string' && message.startsWith(NO_AUDIO_TRACK_PREFIX)) {
            throw new UnsupportedAudioError('This file has no sound to transcribe.');
          }
          throw new UnsupportedAudioError();
        }
        throw error;
      }
      try {
        while (!signal.aborted) {
          const chunk = await native.read(id, CHUNK_MS);
          if (chunk === null || signal.aborted) return;
          yield { startMs: chunk.startMs, samples: toSamples(chunk.data) };
        }
      } finally {
        await native.close(id);
      }
    },
  };
}
