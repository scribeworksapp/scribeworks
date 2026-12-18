import type { TranscriptionStatus } from '../../api/recordingsTypes';
import { LiveStoryHost } from '../../test-support/liveInStory';
import { ServerTranscriptionStatus } from './ServerTranscriptionStatus';

// The status on its own, for measuring it without the rest of the page.
export function ServerTranscriptionStatusStory({
  transcription,
}: {
  transcription: TranscriptionStatus;
}) {
  return (
    <LiveStoryHost>
      <ServerTranscriptionStatus
        recordingId="0193c7a1-0000-7000-8000-000000000001"
        transcription={transcription}
        onChanged={() => undefined}
      />
    </LiveStoryHost>
  );
}
