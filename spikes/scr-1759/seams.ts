// The three places a change plugs into the app's own code. A change is a module that replaces the app's own at one
// place. Every module may also export `configure(options)`, called once before use. Types only: Node drops the imports.
import type { WindowResult } from '../../src/ScribeWorks.Mobile/src/core/speakers/Diarizer';
import type { JoinResult, JoinWindowsOptions } from '../../src/ScribeWorks.Mobile/src/core/speakers/speakerJoin';
import type { Segment } from '../../src/ScribeWorks.Mobile/src/core/recordings/types';
import type { AfterDecode } from '../../src/ScribeWorks.Mobile/src/transcribe/afterDecode';

export type { WindowResult, JoinResult, JoinWindowsOptions, Segment, AfterDecode };

export interface Configurable {
  configure?(options: Record<string, unknown>): void;
}

// join: window speakers to recording speakers. Same signature as the app's joinWindows.
export type JoinSeam = (windows: WindowResult[], options: JoinWindowsOptions) => JoinResult;

// piece: wraps the decode of one phrase piece, so several can be stacked. The innermost is the app's decodeWithRetry.
export interface DecodedPiece {
  text: string;
  language: string;
  ms: number;
  // Seconds from the start of the samples given.
  tokens: string[];
  times: number[];
  durations: number[];
  // All samples sent to the engine for this piece.
  decodedSamples: number;
  // Counts and fixed codes only, never words.
  notes?: Record<string, number | string | boolean>;
}

export interface PieceInput {
  raw: Float32Array;
  gained: Float32Array;
  // The app's own id: parakeet-tdt-0.6b-int8, whisper-small or gigaspeech2-thai.
  modelId: string;
  decode(samples: Float32Array): Promise<DecodedPiece>;
}

export type PieceDecoder = (input: PieceInput) => Promise<DecodedPiece>;

export type PieceSeam = (next: PieceDecoder) => PieceDecoder;

// lines: what happens to decoded lines. Same signature as the app's createAfterDecode.
export type LinesSeam = (onSegment: (segment: Segment) => void) => AfterDecode;
