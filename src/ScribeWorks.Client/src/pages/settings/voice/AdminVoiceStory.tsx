import { useState } from 'react';
import { stubContract } from '../../../test-support/stubContract';
import { AdminVoiceSection } from './AdminVoiceSection';

// Mounts the admin section. golden is a file under src/contracts/voice-profiles (default admin-voice-view.json);
// the spec adds routes for the calls it makes.
export function AdminVoiceStory({ golden = 'admin-voice-view' }: { golden?: string }) {
  useState(() =>
    stubContract({ 'GET /api/admin/voice-profiles': `voice-profiles/${golden}.json` }),
  );
  return <AdminVoiceSection />;
}
