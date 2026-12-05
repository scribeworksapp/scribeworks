import { Route, Routes, useLocation } from 'react-router-dom';
import { LiveStoryHost } from '../test-support/liveInStory';
import { RecordingPage } from './RecordingPage';

// Mounts the page at its route with a marker list page, for its component test. A fake live connection, already live,
// is on window.__live for pushLive, goLive and dropLive.
function ListMarker() {
  const { search } = useLocation();
  return <p>Recordings list{search && ` ${search}`}</p>;
}

export function RecordingPageStory() {
  return (
    <LiveStoryHost>
      <Routes>
        <Route path="/" element={<ListMarker />} />
        <Route path="/recordings/:id" element={<RecordingPage />} />
      </Routes>
    </LiveStoryHost>
  );
}
