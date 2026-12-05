import { Route, Routes } from 'react-router-dom';
import { PendingPage } from './pages/PendingPage';
import { MeProvider } from './SignInGate';

// Mounts the pending page with /api/me and a sign-in page to land on, for its component test.
export function PendingPageStory() {
  return (
    <MeProvider>
      <Routes>
        <Route path="/pending" element={<PendingPage />} />
        <Route path="/sign-in" element={<p>Sign-in page</p>} />
      </Routes>
    </MeProvider>
  );
}
