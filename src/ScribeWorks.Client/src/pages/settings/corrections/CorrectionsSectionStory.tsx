import { useState } from 'react';
import { ToastProvider } from '../../../components/Toast';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { CorrectionsSection } from './CorrectionsSection';

// Mounts Settings > Corrections with the network stubbed by golden files. Each request is logged on window.calls as
// "METHOD path body".
export function CorrectionsSectionStory({
  routes,
  afterPut = [],
  slowFirst,
}: {
  routes: Record<string, StubRoute>;
  // The server's state after each save: the first set answers once one PUT has been made, the next after two, and so on.
  afterPut?: Record<string, StubRoute>[];
  // "METHOD path?query" -> ms: the first request for that key answers late.
  slowFirst?: Record<string, number>;
}) {
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    // fetches[n] answers once n PUTs have been made.
    const fetches = [routes, ...afterPut].map((set) => {
      stubContract(set);
      return globalThis.fetch;
    });
    let puts = 0;
    const slowed = new Set<string>();
    globalThis.fetch = async (input, init) => {
      const method = init?.method ?? 'GET';
      const stubbed = fetches[Math.min(puts, fetches.length - 1)];
      if (method === 'PUT') puts++;
      calls.push(`${method} ${String(input)} ${String(init?.body ?? '')}`.trim());
      const key = `${method} ${String(input)}`;
      const delay = slowFirst?.[key];
      if (delay !== undefined && !slowed.has(key)) {
        slowed.add(key);
        const answer = stubbed(input, init);
        await new Promise((resolve) => setTimeout(resolve, delay));
        return answer;
      }
      return stubbed(input, init);
    };
  });
  return (
    <ToastProvider>
      <CorrectionsSection />
    </ToastProvider>
  );
}
