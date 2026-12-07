import type { LocalRecording } from '../recordings/types';

// Changing People after the run (D11, D13).
export interface SpeakerRerun {
  // Where a re-run would happen: on the phone, on the server, or nowhere (nothing to re-run).
  where(rec: LocalRecording): 'phone' | 'server' | 'none';
  rerun(recordingId: string, people: number | 'auto'): Promise<void>;
}
