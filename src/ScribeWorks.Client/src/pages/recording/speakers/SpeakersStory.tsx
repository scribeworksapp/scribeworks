import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../../../components/Toast';
import { LiveStoryHost } from '../../../test-support/liveInStory';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { RecordingPage } from '../../RecordingPage';
import { goldenFile, goldenRecordingId, type GoldenName } from './goldens';

// Mounts the recording page (the spec mounts it at /recordings/<goldenRecordingId>) with the golden as the network:
// GET of the recording answers with it, and routes adds the spec's own K3 calls. Without golden only routes is served,
// for a spec that serves the recording itself. A fake live connection is on window.__live (see LiveStoryHost).
export function SpeakersStory({
  golden,
  routes,
}: {
  golden?: GoldenName;
  routes?: Record<string, StubRoute>;
}) {
  useState(() =>
    golden || routes
      ? stubContract({
          ...(golden
            ? { [`GET /api/recordings/${goldenRecordingId}`]: goldenFile(golden) }
            : undefined),
          ...routes,
        })
      : undefined,
  );
  return (
    <LiveStoryHost>
      {/* The app's root has a ToastProvider (main.tsx); the clean-up and vocabulary controls need it. */}
      <ToastProvider>
        <Routes>
          <Route path="/" element={<p>Recordings list</p>} />
          <Route path="/recordings/:id" element={<RecordingPage />} />
        </Routes>
      </ToastProvider>
    </LiveStoryHost>
  );
}
