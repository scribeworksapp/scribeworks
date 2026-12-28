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
  // The text's tokens and when each starts, in seconds from the start of the audio given, from the engines that say.
  tokenTexts?: readonly string[];
  tokenTimes?: readonly number[];
}

export interface Decoder {
  readonly modelId: string;
  // True when vocabulary hints were loaded into the engine.
  readonly hotwords?: boolean;
  // `codes` are the languages on for this phrase; none means any language.
  decode(samples: Float32Array, codes: readonly string[]): Promise<Decoded>;
  release(): Promise<void>;
}
