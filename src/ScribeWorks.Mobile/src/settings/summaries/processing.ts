import { useSyncExternalStore } from 'react';
import { useSendsAudio } from '../../serverTranscription/useSendsAudio';
import { useServices } from '../../services/ServicesProvider';
import type { GroupSummary } from '../registry';
import { processingSummaryText } from './processingText';

// Processing & upload: when it runs (always right away, D20) and where the audio goes. Nothing here needs action.
export function useProcessingSummary(): GroupSummary {
  const { uploadSettings } = useServices();
  const { useMobileData } = useSyncExternalStore(uploadSettings.subscribe, uploadSettings.get);
  const uploadAudio = useSendsAudio();
  const text = processingSummaryText({ uploadAudio, useMobileData });
  return { text, needsAction: false };
}
