import { useState } from 'react';
import type { TranscriptionStatus } from '../../api/recordingsTypes';
import { LiveStoryHost } from '../../test-support/liveInStory';
import { ServerTranscriptionStatus } from './ServerTranscriptionStatus';

// The status on its own, for measuring it without the rest of the page and for counting how often it asks for a read.
export function ServerTranscriptionStatusStory({
  transcription,
}: {
  transcription: TranscriptionStatus;
}) {
  const [changes, setChanges] = useState(0);
  return (
    <LiveStoryHost>
      <ServerTranscriptionStatus
        recordingId="0193c7a1-0000-7000-8000-000000000001"
        transcription={transcription}
        onChanged={() => setChanges((n) => n + 1)}
      />
      <output aria-label="Reads asked for">{changes}</output>
    </LiveStoryHost>
  );
}
