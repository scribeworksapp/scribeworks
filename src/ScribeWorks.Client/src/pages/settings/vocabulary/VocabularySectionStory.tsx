import { useState } from 'react';
import { ToastProvider } from '../../../components/Toast';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { VocabularySection } from './VocabularySection';

// Mounts Settings > Vocabulary with the network stubbed by the golden files. Each request is logged on
// window.calls as "METHOD path body".
export function VocabularySectionStory({ routes }: { routes: Record<string, StubRoute> }) {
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
      <VocabularySection />
    </ToastProvider>
  );
}
