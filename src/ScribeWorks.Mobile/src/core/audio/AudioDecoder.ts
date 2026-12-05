export interface PcmChunk {
  startMs: number;
  // 16 kHz mono.
  samples: Float32Array;
}

export interface AudioDecoder {
  decode(uri: string, options: { fromMs: number; signal: AbortSignal }): AsyncIterable<PcmChunk>;
}

export class UnsupportedAudioError extends Error {
  constructor(message = 'This audio format is not supported') {
    super(message);
    this.name = 'UnsupportedAudioError';
  }
}
