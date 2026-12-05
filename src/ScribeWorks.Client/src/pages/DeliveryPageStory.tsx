import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import type { DeliveryDetail } from '../api/webhooksTypes';
import type { StubRoute } from '../test-support/stubContract';
import { logCalls, stubWebhooks } from '../test-support/webhookStubs';
import { DeliveryPage } from './DeliveryPage';

type Props = {
  routes?: Record<string, StubRoute>;
  // Answer Redeliver with the golden detail plus a third try, as the server does.
  redeliverAddsTry?: boolean;
};

// Mounts the delivery page at its route, with the network answered by the golden files, for its component test.
// Each request is logged on window.calls. Routes the test wants to change come in `routes`.
export function DeliveryPageStory({ routes, redeliverAddsTry }: Props) {
  useState(() => {
    stubWebhooks(routes);
    if (redeliverAddsTry) {
      const stubbed = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const response = await stubbed(input, init);
        const href =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (!href.endsWith('/redeliver') || !response.ok) return response;
        const detail = (await response.json()) as DeliveryDetail;
        detail.triesLabel = '3 of 4';
        detail.tries.push({
          number: 3,
          timeLabel: '5 Dec 2026, 09:00:00 UTC',
          httpLabel: '204',
          durationLabel: '98 ms',
          note: 'Redelivered. Done.',
          responseHeaders: null,
          responseBody: null,
        });
        return Response.json(detail);
      };
    }
    logCalls();
  });
  return (
    <Routes>
      <Route path="/settings/webhooks/:id/deliveries/:deliveryId" element={<DeliveryPage />} />
      <Route path="/settings/webhooks/:id/deliveries" element={<p>Delivery log</p>} />
    </Routes>
  );
}
