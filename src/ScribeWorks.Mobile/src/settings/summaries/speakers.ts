import { useEffect, useState } from 'react';
import { useVoiceProfile } from '../../screens/voice/useVoiceProfile';
import { useServices } from '../../services/ServicesProvider';
import type { GroupSummary } from '../registry';
import { speakersSummaryText } from './speakersText';

// The group's line: where speakers are found, then where the voice profile stands. Never needs action.
export function useSpeakersSummary(): GroupSummary {
  const { speakerSettings } = useServices();
  const [, rerender] = useState(0);
  useEffect(() => speakerSettings.subscribe(() => rerender((n) => n + 1)), [speakerSettings]);
  const { page, state } = useVoiceProfile();
  const voice = state === 'loaded' && page ? page.state : null;
  return { text: speakersSummaryText(speakerSettings.get().onPhone, voice), needsAction: false };
}
