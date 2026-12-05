import { Route, Routes } from 'react-router-dom';
import { LiveStoryHost } from '../test-support/liveInStory';
import { RecordingPage } from './RecordingPage';

// Mounts the page at its route with a marker list page, for its component test. A fake live connection, already live,
// is on window.__live for pushLive, goLive and dropLive.
export function RecordingPageStory() {
  return (
    <LiveStoryHost>
      <Routes>
        <Route path="/" element={<p>Recordings list</p>} />
        <Route path="/recordings/:id" element={<RecordingPage />} />
      </Routes>
    </LiveStoryHost>
  );
}
