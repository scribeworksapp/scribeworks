import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LiveStoryHost } from '../../test-support/liveInStory';
import { stubContract, type StubRoute } from '../../test-support/stubContract';
import { RecordingsPage } from '../RecordingsPage';

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

// Mounts the page for its component test (the harness supplies the router), shows the
// location, and, when given routes, serves golden contract files as the network. A fake live
// connection, already live, is on window.__live for pushLive, goLive and dropLive.
export function RecordingsStory({ routes }: { routes?: Record<string, StubRoute> }) {
  useState(() => (routes ? stubContract(routes) : undefined));
  return (
    <LiveStoryHost>
      <Where />
      <RecordingsPage />
    </LiveStoryHost>
  );
}
