import { Route, Routes } from 'react-router-dom';
import { RecordingPage } from './RecordingPage';

// Mounts the page at its route with a marker list page, for its component test.
export function RecordingPageStory() {
  return (
    <Routes>
      <Route path="/" element={<p>Recordings list</p>} />
      <Route path="/recordings/:id" element={<RecordingPage />} />
    </Routes>
  );
}
