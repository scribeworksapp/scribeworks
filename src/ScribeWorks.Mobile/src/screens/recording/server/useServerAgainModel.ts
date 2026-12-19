import type { LocalRecording } from '../../../core/recordings/types';
import type { SpeechModelOption } from '../../../core/transcription/TranscriptionApi';
import { useServerTranscription } from '../../../serverTranscription/useServerTranscription';

// The model the server would transcribe this recording with again. Null unless the server has its audio and the person has
// server transcription on.
export function useServerAgainModel(rec: LocalRecording): SpeechModelOption | null {
  const server = useServerTranscription();
  return server.inEffect && rec.serverId && rec.audioUploaded ? server.chosen : null;
}
