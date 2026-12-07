import type { WindowResult } from './Diarizer';

/** Window results, centroids included. They stay on the phone. */
export interface SpeakerWindowStore {
  /** In window index order. */
  load(recordingId: string): Promise<WindowResult[]>;
  /** A window with the same index replaces the saved one. */
  append(recordingId: string, window: WindowResult): Promise<void>;
  clear(recordingId: string): Promise<void>;
}
