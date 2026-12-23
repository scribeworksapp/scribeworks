import type { HostEnv } from '../../lockedSync/host';
import type { WindowResult } from '../speakers/Diarizer';

// C2: what the phone did while recording, one record per recording. Times are positions in the main recording's file.
export const LIVE_WINDOW_MS = 300_000;
// The readable copy and the m4a can differ by this much, so a head start may reach this far past the recording.
export const HEAD_START_SLACK_MS = 500;

export interface HeadStartPiece {
  startMs: number;
  endMs: number;
  // Not empty.
  text: string;
  language?: string;
  levelDb: number | null;
  // The languages it was decoded with.
  codes: readonly string[];
}

export interface HeadStart {
  version: 1;
  // The native id of the recording.
  recordingId: string;
  // Whether phrases were cut at speaker turns.
  cut: 'turns' | 'none';
  // Index 0.., each starting where the one before ends, from 0.
  windows: WindowResult[];
  modelId: string;
  pieces: HeadStartPiece[];
  // Everything before this is decoded, silence included.
  coveredToMs: number;
  decodeMs: number;
  vocabularyHints: boolean;
}

export interface HeadStartStore {
  load(recordingId: string): Promise<HeadStart | null>;
  // Replaces.
  save(headStart: HeadStart): Promise<void>;
  clear(recordingId: string): Promise<void>;
  ids(): Promise<string[]>;
}

// What the steps after Stop ask for.
export interface HeadStarts {
  // Waits for the job in progress, then gives what was saved, or null. Safe to call again. Rejects only with an
  // AbortError, when the signal aborts first; a store that fails gives null.
  finish(recordingId: string, signal: AbortSignal): Promise<HeadStart | null>;
  // Also drops the result of a job still running, and makes a waiting finish() give null.
  clear(recordingId: string): Promise<void>;
}

// C8: the services' runner. start is called once per runtime and returns its stop.
export interface HeadStartRunner extends HeadStarts {
  start(env: HostEnv): () => void;
}
