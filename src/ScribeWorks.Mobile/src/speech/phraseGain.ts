// The samples to decode for a piece of speech: the piece as it is, or louder when it is quiet.
// TODO: raise quiet pieces by the gain the cutter trial chose, up to its limit.
export function phraseGain(samples: Float32Array): Float32Array {
  return samples;
}
