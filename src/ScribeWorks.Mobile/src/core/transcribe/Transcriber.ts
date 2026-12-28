import type { AudioDecoder } from '../audio/AudioDecoder';
import type { HeadStartPiece } from '../headStart/HeadStart';
import type { LanguageSpan } from '../languages/spans';
import type { LocalRecording, Segment, SpeakerTurn } from '../recordings/types';
import type { ModelFiles } from './ModelStore';

export interface TranscribeOptions {
  decoder: AudioDecoder;
  model: ModelFiles;
  // The languages on, by recording time (K2); an empty span means any language.
  languages: readonly LanguageSpan[];
  // Ignored when headStart is given.
  fromMs: number;
  // What was decoded while recording (C7): the pieces go through the after-decode step first, then the recording is
  // decoded from coveredToMs. The caller has already picked a coveredToMs that falls in a silence.
  headStart?: { pieces: readonly HeadStartPiece[]; coveredToMs: number };
  // The row's speaker turns; with them every segment carries a speaker, and is cut at a speaker change unless cutTurns
  // is given.
  turns?: SpeakerTurn[];
  // Where to cut instead of turns, for a model whose speakers the rule only names (SCR-1817).
  cutTurns?: SpeakerTurn[];
  signal: AbortSignal;
  onSegment: (segment: Segment) => void;
  onProgress: (fraction: number) => void;
}

export interface TranscribeResult {
  language: string;
  engine: string;
  words: number;
  // Time spent decoding phrases in this run, in ms.
  decodeMs: number;
  // Whether vocabulary hints went to the engine.
  vocabularyHints: boolean;
}

export interface Transcriber {
  transcribe(rec: LocalRecording, options: TranscribeOptions): Promise<TranscribeResult>;
}
