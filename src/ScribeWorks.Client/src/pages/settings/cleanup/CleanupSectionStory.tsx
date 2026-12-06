import { useState } from 'react';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { CleanupSection } from './CleanupSection';

// Mounts Settings > Clean-up with the network stubbed by the golden files. Each request is logged on window.calls as
// "METHOD path body".
export function CleanupSectionStory({ routes }: { routes: Record<string, StubRoute> }) {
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
  return <CleanupSection />;
}
