import { useState } from 'react';
import type { RecordingWebhooks } from '../../api/webhooksTypes';
import type { StubRoute } from '../../test-support/stubContract';
import { logCalls, stubWebhooks } from '../../test-support/webhookStubs';
import { WebhooksBox } from './WebhooksBox';

// The recording the golden files are written about.
const RECORDING = '0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10';

declare global {
  interface Window {
    // Each reply the box handed to its page, in order.
    changes?: RecordingWebhooks[];
    // The body of each PUT the box sent, in order.
    bodies?: string[];
  }
}

// Mounts the Webhooks box for its component test, starting from `initial` (the golden file when left out), with the
// network answered by the golden files. Requests are logged on window.calls and replies given to the page on
// window.changes. Routes the test wants to change come in `routes`.
export function WebhooksBoxStory({
  initial,
  routes,
}: {
  initial: RecordingWebhooks;
  routes?: Record<string, StubRoute>;
}) {
  useState(() => {
    stubWebhooks(routes);
    logCalls();
    window.changes = [];
    window.bodies = [];
    const inner = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      if ((init?.method ?? 'GET').toUpperCase() === 'PUT') window.bodies?.push(String(init?.body));
      return inner(input, init);
    };
  });
  const [webhooks, setWebhooks] = useState(initial);
  return (
    <WebhooksBox
      recordingId={RECORDING}
      webhooks={webhooks}
      onChange={(next) => {
        window.changes?.push(next);
        setWebhooks(next);
      }}
    />
  );
}
