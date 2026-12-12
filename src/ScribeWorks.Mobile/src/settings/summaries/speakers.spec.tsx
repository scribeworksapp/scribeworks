import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakeSpeakerSettings } from '../../core/speakers/fakeSpeakerSettings';
import { createFakeVoiceProfileApi } from '../../core/voice/fakeVoiceProfileApi';
import type { VoiceProfilePage } from '../../core/voice/types';
import { ServicesProvider } from '../../services/ServicesProvider';
import { golden } from '../../upload/goldenShape';
import { useSpeakersSummary } from './speakers';

describe('SpeakersSummaryNamesWhereAndYourVoice', () => {
  it('reads the setting and the voice profile, and is never red', async () => {
    const speakerSettings = createFakeSpeakerSettings({ onPhone: false });
    const voiceProfile = createFakeVoiceProfileApi({
      pageResult: golden('voice-profiles/voice-profile-page-ready.json') as VoiceProfilePage,
    });
    const { result } = await renderHook(() => useSpeakersSummary(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ServicesProvider overrides={{ speakerSettings, voiceProfile }}>
          {children}
        </ServicesProvider>
      ),
    });

    await waitFor(() => expect(result.current.text).toBe('On your server · your voice set up'));
    expect(result.current.needsAction).toBe(false);
  });
});
