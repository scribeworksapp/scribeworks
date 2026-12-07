import { useState } from 'react';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { logCalls } from '../../../test-support/webhookStubs';
import { ChangesView } from './ChangesView';

const ID = '0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10';
const PATH = `GET /api/recordings/${ID}/cleanup/changes`;

function stubbed(route: StubRoute): typeof fetch {
  const restore = stubContract({ [PATH]: route });
  const stub = globalThis.fetch;
  restore();
  return stub;
}

// Mounts the Changes view for its component test, with the network answered by golden files.
// `first` answers the first request (the golden changes.json when left out) and `then` every request after it.
// Requests are logged on window.calls.
export function ChangesViewStory({
  first,
  then,
  changesLabel = '1,204 words removed · 63 rewrites',
}: {
  first?: StubRoute;
  then?: StubRoute;
  changesLabel?: string | null;
}) {
  useState(() => {
    const one = stubbed(first ?? 'cleanup/changes.json');
    const next = stubbed(then ?? first ?? 'cleanup/changes.json');
    let requests = 0;
    globalThis.fetch = (input, init) => (requests++ === 0 ? one : next)(input, init);
    logCalls();
  });
  return <ChangesView recordingId={ID} changesLabel={changesLabel} onSeek={() => {}} />;
}
