import type { TranscriptionStatus } from '../../api/recordingsTypes';

type Props = {
  recordingId: string;
  transcription: TranscriptionStatus;
  // Re-reads the page after a retry (CanRetry, W12).
  onChanged: () => void;
};

// W10 to W12: stands in for the transcript while the server is still waiting for the audio, queued, running or has
// failed. Empty until the page task fills it; it renders nothing for the other states.
export function ServerTranscriptionStatus(props: Props) {
  void props;
  return <section aria-label="Server transcription" data-testid="server-transcription-status" />;
}
