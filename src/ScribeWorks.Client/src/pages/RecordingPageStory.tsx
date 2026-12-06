import { useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { LiveStoryHost } from '../test-support/liveInStory';
import { stubWebhooks } from '../test-support/webhookStubs';
import { RecordingPage } from './RecordingPage';

// Mounts the page at its route with a marker list page, for its component test. A fake live connection, already live,
// is on window.__live for pushLive, goLive and dropLive.
function ListMarker() {
  const { search } = useLocation();
  return <p>Recordings list{search && ` ${search}`}</p>;
}

export function RecordingPageStory() {
  // The recording's webhooks box asks the webhook routes; the recording itself is the spec's own route.
  useState(() => stubWebhooks());
  return (
    <LiveStoryHost>
      <Routes>
        <Route path="/" element={<ListMarker />} />
        <Route path="/recordings/:id" element={<RecordingPage />} />
      </Routes>
    </LiveStoryHost>
  );
}
