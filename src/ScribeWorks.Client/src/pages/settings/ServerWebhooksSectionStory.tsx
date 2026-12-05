import { useState } from 'react';
import type { StubRoute } from '../../test-support/stubContract';
import { logCalls, stubWebhooks } from '../../test-support/webhookStubs';
import { ServerWebhooksSection } from './ServerWebhooksSection';

// Mounts the Server webhooks section for its component test, with the network answered by the golden files. Each
// request is logged on window.calls. Routes the test wants to change come in `routes`.
export function ServerWebhooksSectionStory({ routes }: { routes?: Record<string, StubRoute> }) {
  useState(() => {
    stubWebhooks(routes);
    logCalls();
  });
  return <ServerWebhooksSection />;
}
