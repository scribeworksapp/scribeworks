import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { MeProvider } from '../SignInGate';
import { stubWebhooks } from '../test-support/webhookStubs';
import { SettingsPage } from './SettingsPage';

// Mounts the page at /settings/:section? as the app routes it, with /api/me read from the network and the webhook
// routes answered by the golden files.
export function SettingsPageStory() {
  useState(() => stubWebhooks());
  return (
    <MeProvider>
      <Routes>
        <Route path="/settings/:section?" element={<SettingsPage />} />
      </Routes>
    </MeProvider>
  );
}
