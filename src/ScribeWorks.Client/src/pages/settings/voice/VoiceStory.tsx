import { useState } from 'react';
import { stubContract } from '../../../test-support/stubContract';
import { VoiceProfileSection } from './VoiceProfileSection';

export type VoiceGolden = 'off' | 'none' | 'ready' | 'needs-remake' | 'needs-consent';

// Mounts the section with GET /api/voice-profile answered by a V2 golden. Without golden nothing is stubbed, so the
// spec serves the network itself (page.route).
export function VoiceStory({ golden }: { golden?: VoiceGolden }) {
  useState(() =>
    golden
      ? stubContract({
          'GET /api/voice-profile': `voice-profiles/voice-profile-page-${golden}.json`,
        })
      : undefined,
  );
  return <VoiceProfileSection />;
}
