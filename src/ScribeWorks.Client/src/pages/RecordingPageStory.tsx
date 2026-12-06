import { useEffect, useState } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { LiveStoryHost } from '../test-support/liveInStory';
import { stubWebhooks } from '../test-support/webhookStubs';
import { RecordingPage } from './RecordingPage';

// Mounts the page at its route with a marker list page, for its component test. A fake live connection, already live,
// is on window.__live for pushLive, goLive and dropLive.
function ListMarker() {
  const { search } = useLocation();
  return <p>Recordings list{search && ` ${search}`}</p>;
}

// Hands the test a way to change the address while the page stays mounted: window.goTo('/recordings/<id>?t=30').
function Navigator() {
  const navigate = useNavigate();
  useEffect(() => {
    (window as unknown as { goTo: (to: string) => void }).goTo = (to) => void navigate(to);
  }, [navigate]);
  return null;
}

// Pushes the page down after mount, as late fonts or content would: window.shiftLayout().
function LateContent() {
  const [shifted, setShifted] = useState(false);
  useEffect(() => {
    (window as unknown as { shiftLayout: () => void }).shiftLayout = () => setShifted(true);
  }, []);
  return shifted ? <div data-testid="late-content" style={{ height: 1500 }} /> : null;
}

export function RecordingPageStory() {
  // The recording's webhooks box asks the webhook routes; the recording itself is the spec's own route.
  useState(() => stubWebhooks());
  return (
    <LiveStoryHost>
      <Navigator />
      <LateContent />
      <Routes>
        <Route path="/" element={<ListMarker />} />
        <Route path="/recordings/:id" element={<RecordingPage />} />
      </Routes>
    </LiveStoryHost>
  );
}
