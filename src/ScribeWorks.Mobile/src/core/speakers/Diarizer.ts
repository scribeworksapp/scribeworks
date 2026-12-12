import type { PcmChunk } from '../audio/AudioDecoder';
import type { DownloadedFiles } from '../transcribe/ModelStore';

export interface WindowAudio {
  index: number;
  startMs: number;
  endMs: number;
  chunks: AsyncIterable<PcmChunk>;
}

export interface SpeakerTurn {
  startMs: number;
  endMs: number;
}

export interface WindowTurn extends SpeakerTurn {
  /** The window-local speaker. */
  local: number;
}

export interface WindowSpeaker {
  local: number;
  /** L2-normalised mean of CAM++ embeddings over up to 20 of the speaker's longest turns of at least 1 s; null with no such turn. */
  centroid: number[] | null;
  speechMs: number;
}

/** Times are absolute ms in the recording. */
export interface WindowResult {
  index: number;
  startMs: number;
  endMs: number;
  turns: WindowTurn[];
  speakers: WindowSpeaker[];
}

export interface DiarizeOptions {
  /** Files with the roles `segmentation` and `embedding`. */
  models: DownloadedFiles;
  expectedSpeakers?: number;
  threshold: number;
  threads: number;
}

export interface Diarizer {
  available(): Promise<boolean>;
  diarizeWindow(
    window: WindowAudio,
    options: DiarizeOptions,
    onProgress: (fraction: number) => void,
    signal: AbortSignal,
  ): Promise<WindowResult>;
}
