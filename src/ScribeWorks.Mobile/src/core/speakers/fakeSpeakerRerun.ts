import type { LocalRecording } from '../recordings/types';
import type { SpeakerRerun } from './SpeakerRerun';

export interface FakeSpeakerRerun extends SpeakerRerun {
  calls: { recordingId: string; people: number | 'auto' }[];
}

export function createFakeSpeakerRerun(
  where: (rec: LocalRecording) => 'phone' | 'server' | 'none' = () => 'none',
): FakeSpeakerRerun {
  const calls: FakeSpeakerRerun['calls'] = [];
  return {
    calls,
    where,
    async rerun(recordingId, people) {
      calls.push({ recordingId, people });
    },
  };
}
