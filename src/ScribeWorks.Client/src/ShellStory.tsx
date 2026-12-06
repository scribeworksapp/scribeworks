import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Shell } from './Shell';
import { MeProvider } from './SignInGate';
import { stubWebhooks } from './test-support/webhookStubs';

// Mounts Shell alone (with /api/me) for its component test. The Shell reads the webhook notices, here none.
export function ShellStory() {
  useState(() => stubWebhooks({ 'GET /api/webhooks/notices': 'webhooks/notices-empty.json' }));
  return (
    <MeProvider>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<p>Page body</p>} />
        </Route>
      </Routes>
    </MeProvider>
  );
}
