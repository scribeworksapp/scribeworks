import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import type { StubRoute } from './test-support/stubContract';
import { logCalls, stubWebhooks } from './test-support/webhookStubs';
import { WebhookNotices } from './WebhookNotices';

// Mounts the banner for its component test, with the notices answered by the golden files (routes can replace them).
// Each request is logged on window.calls. The log page is a stand-in so a click on the link has somewhere to go.
export function WebhookNoticesStory({ routes }: { routes?: Record<string, StubRoute> }) {
  useState(() => {
    stubWebhooks(routes);
    logCalls();
  });
  return (
    <Routes>
      <Route path="/settings/webhooks/:id/deliveries" element={<p>Delivery log</p>} />
      <Route path="*" element={<WebhookNotices />} />
    </Routes>
  );
}
