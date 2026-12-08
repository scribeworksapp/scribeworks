export interface Embedder {
  available(): Promise<boolean>;
  /** L2-normalised. */
  embed(samples: Float32Array): Promise<Float32Array>;
}
