import { useRouter } from 'expo-router';
import type { VoiceProfileState } from '../../core/voice/types';
import { SettingsRow } from '../../theme';
import { useVoiceProfile } from './useVoiceProfile';

const values: Record<VoiceProfileState, string> = {
  ready: 'On',
  none: 'Not set up',
  off: 'Off on this server',
  needs_consent: 'Sign again',
  needs_remake: 'Make it again',
  unknown: '',
};

// The Settings › Speakers & voice row that opens the voice profile page. The value is empty until the page has loaded, and
// stays empty if loading failed; the row still opens the screen.
export function VoiceProfileRow() {
  const router = useRouter();
  const { page, state } = useVoiceProfile();
  const value = state === 'loaded' && page ? values[page.state] : '';
  return (
    <SettingsRow
      testID="voice-profile-row"
      title="Voice profile"
      description="Labels you as You in your recordings"
      value={value || undefined}
      chevron
      onPress={() => router.push('/voice-profile')}
    />
  );
}
