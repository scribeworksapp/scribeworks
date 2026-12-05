import { useState } from 'react';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { TemplatesSection } from './TemplatesSection';

// Mounts Settings > Summary templates with the network stubbed by C4's golden files. Each request is logged on
// window.calls as "METHOD path body".
// `after` replaces the routes once the first non-GET request has gone out, so a list can change after an action.
export function TemplatesSectionStory({
  routes,
  after,
}: {
  routes: Record<string, StubRoute>;
  after?: Record<string, StubRoute>;
}) {
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    stubContract(routes);
    let stubbed = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${String(input)} ${String(init?.body ?? '')}`.trim());
      const response = stubbed(input, init);
      if (after && method !== 'GET') {
        stubContract(after);
        stubbed = globalThis.fetch;
        globalThis.fetch = (i, n) => {
          calls.push(`${n?.method ?? 'GET'} ${String(i)} ${String(n?.body ?? '')}`.trim());
          return stubbed(i, n);
        };
      }
      return response;
    };
  });
  return <TemplatesSection />;
}
