import { useSyncExternalStore } from 'react';
import { useServices } from '../services/ServicesProvider';
import { useServerTranscription } from './useServerTranscription';

// Whether a recording made now sends its audio: the person has Upload audio on, or the server transcribes it.
export function useSendsAudio(): boolean {
  const { uploadSettings } = useServices();
  const { uploadAudio } = useSyncExternalStore(uploadSettings.subscribe, uploadSettings.get);
  const { inEffect } = useServerTranscription();
  return inEffect || uploadAudio;
}
