import type { Decoded } from './types';

// Decodes one piece. `raw` is the piece as cut, `gained` is what phraseGain made of it, and `decode` runs the engine on
// whatever it is given. The engine's own language and length retries stay inside `decode`.
// TODO: decode the raw piece again when the first answer is thin and keep the better one.
export const decodeWithRetry: (
  decode: (samples: Float32Array) => Promise<Decoded>,
  raw: Float32Array,
  gained: Float32Array,
  modelId: string,
) => Promise<Decoded> = (decode, _raw, gained) => decode(gained);
