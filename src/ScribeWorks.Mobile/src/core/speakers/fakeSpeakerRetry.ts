import type { LocalRecording } from '../recordings/types';
import type { SpeakerRetry } from './SpeakerRetry';

export interface FakeSpeakerRetry extends SpeakerRetry {
  calls: string[];
}

export function createFakeSpeakerRetry(
  canRetry: (rec: LocalRecording) => boolean = () => false,
): FakeSpeakerRetry {
  const calls: string[] = [];
  return {
    calls,
    canRetry,
    async retry(recordingId) {
      calls.push(recordingId);
    },
  };
}
