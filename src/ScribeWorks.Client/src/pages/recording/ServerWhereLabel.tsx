import { ServerIcon } from '../../components/icons';
import type { TranscriptionStatus } from '../../api/recordingsTypes';

// "Transcribed on the server · <model>" in the header's meta row. Nothing for a recording the phone transcribed.
export function ServerWhereLabel({ transcription }: { transcription: TranscriptionStatus }) {
  if (!transcription.whereLabel) return null;
  return (
    <span className="inline-flex items-center gap-1.5" data-testid="server-where">
      <ServerIcon size={16} />
      {transcription.whereLabel}
    </span>
  );
}
