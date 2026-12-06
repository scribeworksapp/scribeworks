import { useState } from 'react';
import { logCalls } from '../../../test-support/webhookStubs';
import { stubContract } from '../../../test-support/stubContract';
import { ActivityPage } from './ActivityPage';

declare global {
  interface Window {
    // Requests whose address contains this wait until release() is called.
    holdRequests?: string;
    release?: () => void;
    // Requests for a further page (before=) fail.
    failMore?: boolean;
    // Set once a held request has been answered to the page.
    heldAnswered?: boolean;
  }
}

// The activity page with the network answered by the golden file, for its component test. Each request is logged
// on window.calls. The golden's own cursor leads to a second, last page.
export function ActivityPageStory({ empty = false }: { empty?: boolean }) {
  useState(() => {
    const golden = 'agents/activity-page.json';
    stubContract(
      empty
        ? { 'GET /api/agents/activity': '__fixtures__/activity-page-empty.json' }
        : {
            'GET /api/agents/activity': golden,
            'GET /api/agents/activity?agent=e4a86b10-9d27-4c35-8f1a-0b6d3e72c948': golden,
            'GET /api/agents/activity?before=MjAyNi0xMi0wNVQxNjowMjowMA':
              '__fixtures__/activity-page-2.json',
          },
    );
    logCalls();
    const logged = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (window.holdRequests && url.includes(window.holdRequests)) {
        await new Promise<void>((resolve) => (window.release = resolve));
        const answer = await logged(input, init);
        window.heldAnswered = true;
        return answer;
      }
      if (window.failMore && url.includes('before=')) throw new Error('offline');
      return logged(input, init);
    };
  });
  return <ActivityPage />;
}
