import { useState } from 'react';
import { Route, Routes, useParams } from 'react-router-dom';
import { logCalls, stubWebhooks } from '../test-support/webhookStubs';
import type { StubRoute } from '../test-support/stubContract';
import { WebhookPage } from './WebhookPage';

// Stands in for the delivery page, so a spec can see where a click landed.
function DeliveryLanding() {
  const { id, deliveryId } = useParams();
  return <p data-testid="delivery-landing">{`${id}/${deliveryId}`}</p>;
}

// Mounts the webhook page at its three routes, with the network answered by the golden files, for its component
// test. Each request is logged on window.calls. Routes the test wants to change come in `routes`.
export function WebhookPageStory({ routes }: { routes?: Record<string, StubRoute> }) {
  useState(() => {
    stubWebhooks(routes);
    logCalls();
  });
  return (
    <Routes>
      <Route path="/settings/webhooks/new" element={<WebhookPage />} />
      <Route path="/settings/webhooks/:id" element={<WebhookPage />} />
      <Route path="/settings/webhooks/:id/deliveries" element={<WebhookPage />} />
      <Route path="/settings/webhooks/:id/deliveries/:deliveryId" element={<DeliveryLanding />} />
      <Route path="/settings/webhooks" element={<p>Webhooks list</p>} />
      <Route path="/settings/server-webhooks" element={<p>Server webhooks list</p>} />
    </Routes>
  );
}
