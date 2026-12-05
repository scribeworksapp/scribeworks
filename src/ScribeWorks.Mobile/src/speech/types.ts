// A stretch of 16 kHz mono audio cut out by the phrase segmenter.
export interface Phrase {
  id: number;
  samples: Float32Array;
  startedAtMs: number;
  endedAtMs: number;
}

export interface Decoded {
  text: string;
  // The language the engine reports, when it reports one; '' otherwise.
  language: string;
  ms: number;
}

export interface Decoder {
  readonly modelId: string;
  decode(samples: Float32Array): Promise<Decoded>;
  release(): Promise<void>;
}
