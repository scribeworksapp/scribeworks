import { Route, Routes } from 'react-router-dom';
import { PendingPage } from './pages/PendingPage';
import { MeProvider } from './SignInGate';
import { LiveStoryHost } from './test-support/liveInStory';

// Mounts the pending page with /api/me, a live connection inside MeProvider (as main.tsx nests LiveHost), and the home
// and sign-in pages to land on, for its component test.
export function PendingPageStory() {
  return (
    <MeProvider>
      <LiveStoryHost>
        <Routes>
          <Route path="/" element={<p>Home page</p>} />
          <Route path="/pending" element={<PendingPage />} />
          <Route path="/sign-in" element={<p>Sign-in page</p>} />
        </Routes>
      </LiveStoryHost>
    </MeProvider>
  );
}
