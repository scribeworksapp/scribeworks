import type { AudioDecoder } from '../audio/AudioDecoder';
import type { LocalRecording, Segment } from '../recordings/types';
import type { ModelFiles } from './ModelStore';

export interface TranscribeOptions {
  decoder: AudioDecoder;
  model: ModelFiles;
  // 'detect' or a language code.
  language: string;
  fromMs: number;
  signal: AbortSignal;
  onSegment: (segment: Segment) => void;
  onProgress: (fraction: number) => void;
}

export interface TranscribeResult {
  language: string;
  engine: string;
  words: number;
}

export interface Transcriber {
  transcribe(rec: LocalRecording, options: TranscribeOptions): Promise<TranscribeResult>;
}
