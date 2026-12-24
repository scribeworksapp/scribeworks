import type { PcmChunk } from '../core/audio/AudioDecoder';
import type { LiveAudioRef } from '../core/headStart/LiveJobs';

const SAMPLES_PER_MS = 16;
const BYTES_PER_SAMPLE = 2;
const CHUNK_SAMPLES = 30_000 * SAMPLES_PER_MS;

// A file held open for reading. `read` gives exactly `length` bytes from `offset`, or fewer when the file ends first.
export interface LiveAudioHandle {
  read(offset: number, length: number): Promise<Uint8Array>;
  close(): void;
}

export interface LiveAudioFiles {
  open(uri: string): Promise<LiveAudioHandle>;
}

// A copy opened for one job: held until close(), so a delete of the file does not end the job.
export interface LiveAudioSource {
  read(fromMs: number, toMs: number, signal?: AbortSignal): AsyncIterable<PcmChunk>;
  close(): void;
}

export interface LiveAudioReader {
  open(audio: LiveAudioRef): Promise<LiveAudioSource>;
  // Opens the file, reads the span and closes it.
  read(
    audio: LiveAudioRef,
    fromMs: number,
    toMs: number,
    signal?: AbortSignal,
  ): AsyncIterable<PcmChunk>;
}

function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

function floats(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(bytes.length / BYTES_PER_SAMPLE);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * BYTES_PER_SAMPLE, true) / 32768;
  return out;
}

// Reads 16-bit little-endian mono 16 kHz samples from a copy that is still being written. It never reads past `toMs`,
// where the file may not have been written yet, and a file that ends before it is an error.
export function createLiveAudioReader(files: LiveAudioFiles): LiveAudioReader {
  const sourceOf = (audio: LiveAudioRef, handle: LiveAudioHandle): LiveAudioSource => ({
    close: () => handle.close(),
    async *read(fromMs, toMs, signal) {
      const first = Math.floor(fromMs * SAMPLES_PER_MS);
      const end = Math.floor(toMs * SAMPLES_PER_MS);
      for (let at = first; at < end; at += CHUNK_SAMPLES) {
        if (signal?.aborted) throw abortError();
        const count = Math.min(CHUNK_SAMPLES, end - at);
        const bytes = await handle.read(
          audio.dataOffset + at * BYTES_PER_SAMPLE,
          count * BYTES_PER_SAMPLE,
        );
        if (bytes.length < count * BYTES_PER_SAMPLE)
          throw new Error(
            `The live audio ended early: wanted ${count * BYTES_PER_SAMPLE} bytes at sample ${at}, got ${bytes.length}`,
          );
        yield { startMs: at / SAMPLES_PER_MS, samples: floats(bytes) };
      }
    },
  });

  const open = async (audio: LiveAudioRef) => sourceOf(audio, await files.open(audio.uri));

  return {
    open,
    async *read(audio, fromMs, toMs, signal) {
      const source = await open(audio);
      try {
        yield* source.read(fromMs, toMs, signal);
      } finally {
        source.close();
      }
    },
  };
}
