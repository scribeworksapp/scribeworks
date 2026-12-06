import { useState } from 'react';
import type { StubRoute } from '../../test-support/stubContract';
import { logCalls, stubWebhooks } from '../../test-support/webhookStubs';
import { WebhooksSection } from './WebhooksSection';

// Mounts the Webhooks section for its component test, with the network answered by the golden files. Each request is
// logged on window.calls. Routes the test wants to change come in `routes`.
export function WebhooksSectionStory({
  routes,
  failFirstLoad,
}: {
  routes?: Record<string, StubRoute>;
  // The first read of the list answers 500; later reads answer with the golden file.
  failFirstLoad?: boolean;
}) {
  useState(() => {
    stubWebhooks(routes);
    if (failFirstLoad) {
      const inner = globalThis.fetch;
      let failed = false;
      globalThis.fetch = (input, init) => {
        if (!failed && String(input) === '/api/webhooks') {
          failed = true;
          return Promise.resolve(Response.json({ error: 'Boom' }, { status: 500 }));
        }
        return inner(input, init);
      };
    }
    logCalls();
  });
  return <WebhooksSection />;
}
