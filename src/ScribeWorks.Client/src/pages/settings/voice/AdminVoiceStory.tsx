import { useState } from 'react';
import { stubContract } from '../../../test-support/stubContract';
import { AdminVoiceSection } from './AdminVoiceSection';

// Mounts the admin section. With golden (a file under src/contracts/voice-profiles, such as admin-voice-view) GET
// /api/admin/voice-profiles is answered by it. Without golden nothing is stubbed, so the spec serves the network
// itself (page.route).
export function AdminVoiceStory({ golden }: { golden?: string }) {
  useState(() =>
    golden
      ? stubContract({ 'GET /api/admin/voice-profiles': `voice-profiles/${golden}.json` })
      : undefined,
  );
  return <AdminVoiceSection />;
}
