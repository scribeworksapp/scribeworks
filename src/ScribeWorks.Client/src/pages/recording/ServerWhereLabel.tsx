import type { TranscriptionStatus } from '../../api/recordingsTypes';

// W9: "Transcribed on the server · <model>" in the header's meta row. Empty until the page task fills it; it must render
// nothing for a recording the phone transcribed.
export function ServerWhereLabel({ transcription }: { transcription: TranscriptionStatus }) {
  void transcription;
  return null;
}
