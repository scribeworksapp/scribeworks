import type { LanguageSpan } from '../languages/spans';
import type { LocalRecording } from '../recordings/types';
import type { RecorderStatus } from '../../../modules/lock-card';

export class MicPermissionError extends Error {
  constructor(readonly canAskAgain: boolean) {
    super('Microphone permission was denied');
    this.name = 'MicPermissionError';
  }
}

export interface MicSource {
  // Asks for the mic if needed; throws MicPermissionError when denied.
  start(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  bookmark(): Promise<void>;
  // Kept in JS memory for the current recording; never sent to native.
  setTitle(title: string): void;
  // The languages of the recording in progress by time, or the defaults when idle (K4). The same array object until
  // it changes.
  languages(): readonly LanguageSpan[];
  // Turns these languages on from `status().elapsedMs` (through `withChange`) and calls the subscribers. Kept in JS
  // memory for the current recording; `stop()` saves the spans on the row.
  setLanguages(codes: readonly string[]): void;
  // Native stop, then drain; resolves with this recording's row.
  stop(): Promise<LocalRecording>;
  discard(): Promise<void>;
  // getStatus(); a screen polls it for the clock and the level.
  status(): RecorderStatus;
  // onStatus.
  subscribe(listener: (status: RecorderStatus) => void): () => void;
  // Saves every pending stop to the repo (SCR-556 D7).
  drain(): Promise<void>;
}

export interface MicPermissionPort {
  get(): Promise<{ granted: boolean; canAskAgain: boolean }>;
  request(): Promise<{ granted: boolean; canAskAgain: boolean }>;
}
