import { useState } from 'react';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { SummariesSection } from './SummariesSection';

// Mounts Settings > Summaries with the network stubbed by C4's golden files. Each request is logged on window.calls as
// "METHOD path body".
export function SummariesSectionStory({ routes }: { routes: Record<string, StubRoute> }) {
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    stubContract(routes);
    const stubbed = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      calls.push(`${init?.method ?? 'GET'} ${String(input)} ${String(init?.body ?? '')}`.trim());
      return stubbed(input, init);
    };
  });
  return <SummariesSection />;
}
