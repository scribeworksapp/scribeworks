import type { Embedder } from '../core/speakers/Embedder';
import type { DownloadedFiles } from '../core/transcribe/ModelStore';
import { loadDiarizationBinding, requireDiarizationBinding } from './sherpaDiarization';

const SAMPLE_RATE = 16_000;
const THREADS = 2;

function normalise(values: number[]): Float32Array {
  const norm = Math.hypot(...values) || 1;
  return Float32Array.from(values, (v) => v / norm);
}

// C1 Embedder: one extractor per instance, made on the first embed and kept for the instance's life.
export function createNativeEmbedder(models: DownloadedFiles): Embedder {
  let handle: Promise<string> | null = null;
  const extractor = () => {
    handle ??= (async () => {
      const native = await requireDiarizationBinding();
      // A missing role reaches the binding as an empty path, which it rejects with its own "not found" message.
      return (await native.createExtractor(models.files.embedding ?? '', THREADS)).handle;
    })();
    handle.catch(() => {
      handle = null;
    });
    return handle;
  };
  return {
    available: async () => (await loadDiarizationBinding()) !== null,
    embed: async (samples) => {
      const native = await requireDiarizationBinding();
      return normalise(await native.computeEmbedding(await extractor(), samples, SAMPLE_RATE));
    },
  };
}
