import { useState } from 'react';
import { ToastProvider } from '../../../components/Toast';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { TagsSection } from './TagsSection';

type Inline = { status: number; body?: unknown };
type Answer = Inline | Inline[];

// Mounts Settings > Tags with the network stubbed by the golden files. `inline` answers a route with a body written in
// the test, for the cases no golden file covers (a full list, a count of 1 or 0). Each request is logged on window.calls
// as "METHOD path body".
export function TagsSectionStory({
  routes,
  inline = {},
}: {
  routes: Record<string, StubRoute>;
  inline?: Record<string, Answer>;
}) {
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    stubContract(routes);
    const stubbed = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      calls.push(`${method} ${String(input)} ${String(init?.body ?? '')}`.trim());
      // A list answers its requests in order; the last answer repeats.
      const answer = inline[`${method} ${String(input)}`];
      const own = Array.isArray(answer) ? (answer.length > 1 ? answer.shift() : answer[0]) : answer;
      if (own)
        return Promise.resolve(
          new Response(own.body === undefined ? null : JSON.stringify(own.body), {
            status: own.status,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      return stubbed(input, init);
    };
  });
  return (
    <ToastProvider>
      <TagsSection />
    </ToastProvider>
  );
}
