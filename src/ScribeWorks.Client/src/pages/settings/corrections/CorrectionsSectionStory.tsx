import { useState } from 'react';
import { ToastProvider } from '../../../components/Toast';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { CorrectionsSection } from './CorrectionsSection';

// Mounts Settings > Corrections with the network stubbed by golden files. Each request is logged on window.calls as
// "METHOD path body".
export function CorrectionsSectionStory({ routes }: { routes: Record<string, StubRoute> }) {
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
  return (
    <ToastProvider>
      <CorrectionsSection />
    </ToastProvider>
  );
}
