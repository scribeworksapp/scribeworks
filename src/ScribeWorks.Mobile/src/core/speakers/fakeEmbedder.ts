import type { Embedder } from './Embedder';

/** Returns the scripted vector for each call in turn, the last one after that. */
export function createFakeEmbedder(
  vectors: Float32Array[] = [Float32Array.of(1, 0)],
  available = true,
): Embedder {
  let next = 0;
  return {
    available: async () => available,
    embed: async () => {
      const vector = vectors[Math.min(next, vectors.length - 1)] ?? new Float32Array();
      next += 1;
      return vector.slice();
    },
  };
}
