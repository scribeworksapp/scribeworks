import type { LocalRecording } from '../recordings/types';

// D15: after the phone gave up on speakers, a person can ask it to try once more. The audio never leaves the phone
// because of it, and the transcript is not made again.
export interface SpeakerRetry {
  // True when a retry would run: the audio is still here, the transcript is done and the phone gave up or could not start.
  canRetry(rec: LocalRecording): boolean;
  // Finds the speakers again and gives the lines their new speakers; pushes them to the server when the recording is
  // already there. Rejects with the reason when it cannot finish. onProgress gets 0..1 while it runs.
  retry(recordingId: string, onProgress?: (fraction: number) => void): Promise<void>;
}
