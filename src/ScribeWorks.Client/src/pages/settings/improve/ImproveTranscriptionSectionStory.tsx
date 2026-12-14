import { useState } from 'react';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { ImproveTranscriptionSection } from './ImproveTranscriptionSection';

// Mounts Settings > Improve transcription with the network stubbed by the golden files. Each request is logged on
// window.calls as "METHOD path body".
export function ImproveTranscriptionSectionStory({
  routes,
  afterPut,
}: {
  routes: Record<string, StubRoute>;
  // Answers every request once a PUT has been made: the server's state after the save.
  afterPut?: Record<string, StubRoute>;
}) {
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    stubContract(routes);
    const before = globalThis.fetch;
    if (afterPut) stubContract(afterPut);
    const after = globalThis.fetch;
    let putMade = false;
    globalThis.fetch = (input, init) => {
      const stubbed = putMade ? after : before;
      if (init?.method === 'PUT') putMade = true;
      calls.push(`${init?.method ?? 'GET'} ${String(input)} ${String(init?.body ?? '')}`.trim());
      return stubbed(input, init);
    };
  });
  return <ImproveTranscriptionSection />;
}
