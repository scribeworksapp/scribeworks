import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../components/Toast';
import { MeProvider } from '../SignInGate';
import { stubWebhooks } from '../test-support/webhookStubs';
import { SettingsPage } from './SettingsPage';

// Mounts the page at /settings/:section? as the app routes it, with /api/me read from the network and the webhook
// routes answered by the golden files.
export function SettingsPageStory() {
  useState(() => stubWebhooks());
  return (
    <MeProvider>
      {/* The app's root has a ToastProvider (main.tsx); the vocabulary section needs it. */}
      <ToastProvider>
        <Routes>
          <Route path="/settings/:section?" element={<SettingsPage />} />
        </Routes>
      </ToastProvider>
    </MeProvider>
  );
}
