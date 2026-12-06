import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { stubContract } from '../../test-support/stubContract';
import { ConsentPage } from './ConsentPage';

// Mounts the consent page for its component test, with the network stubbed by C2's goldens. Each
// request is reported to the test's recordCall function as "METHOD path body".
export function ConsentPageStory({
  view,
  decision = 'agents/consent-decision.json',
  decisionStatus = 200,
  renameRequested,
  viewAfterPost,
}: {
  view: string;
  decision?: string;
  decisionStatus?: number;
  // Overrides the golden's renameRequested, for an agent that asked only to read.
  renameRequested?: boolean;
  // The golden the GET serves once a POST has been answered, for the re-read after a 409 or a sign-out.
  viewAfterPost?: string;
}) {
  useState(() => {
    const errorFile =
      decisionStatus === 404 ? 'agents/error-consent-gone.json' : 'agents/error-agents-off.json';
    stubContract({
      'GET /api/oauth/consent/r1': view,
      'POST /api/oauth/consent/r1':
        decisionStatus === 200 ? decision : { status: decisionStatus, file: errorFile },
      'POST /api/auth/sign-out': { status: 204 },
    });
    const stubbed = globalThis.fetch;
    let answered: typeof fetch | null = null;
    if (viewAfterPost) {
      stubContract({ 'GET /api/oauth/consent/r1': viewAfterPost });
      answered = globalThis.fetch;
      globalThis.fetch = stubbed;
    }
    let posted = false;
    globalThis.fetch = async (input, init) => {
      const record = (window as unknown as { recordCall?: (call: string) => void }).recordCall;
      record?.(`${init?.method ?? 'GET'} ${String(input)} ${String(init?.body ?? '')}`.trim());
      const isGet = (init?.method ?? 'GET') === 'GET';
      if (!isGet) posted = true;
      const response = await (isGet && posted && answered ? answered : stubbed)(input, init);
      if (renameRequested === undefined || (init?.method ?? 'GET') !== 'GET') return response;
      return Response.json({ ...(await response.json()), renameRequested });
    };
  });
  return (
    <Routes>
      <Route path="/oauth/consent" element={<ConsentPage />} />
    </Routes>
  );
}
