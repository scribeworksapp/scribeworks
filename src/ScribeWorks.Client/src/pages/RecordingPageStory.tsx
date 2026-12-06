import { useEffect, useState } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ToastProvider } from '../components/Toast';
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

// Pushes the page down after mount, as late fonts or content would: each window.shiftLayout() adds a block above the
// page. Scroll anchoring is off, as in a browser that lacks it, so the shift really moves the line.
function LateContent() {
  const [shifts, setShifts] = useState(0);
  useEffect(() => {
    (window as unknown as { shiftLayout: () => void }).shiftLayout = () => {
      document.documentElement.style.overflowAnchor = 'none';
      setShifts((n) => n + 1);
    };
  }, []);
  return (
    <>
      {Array.from({ length: shifts }, (_, i) => (
        <div key={i} data-testid="late-content" style={{ height: 1500 }} />
      ))}
    </>
  );
}

export function RecordingPageStory() {
  // The recording's webhooks box asks the webhook routes; the recording itself is the spec's own route.
  useState(() => stubWebhooks());
  return (
    <LiveStoryHost>
      {/* The app's root has a ToastProvider (main.tsx); the clean-up controls on the page need it. */}
      <ToastProvider>
        <Navigator />
        <LateContent />
        <Routes>
          <Route path="/" element={<ListMarker />} />
          <Route path="/recordings/:id" element={<RecordingPage />} />
        </Routes>
      </ToastProvider>
    </LiveStoryHost>
  );
}
