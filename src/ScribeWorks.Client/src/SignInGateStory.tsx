import { Route, Routes } from 'react-router-dom';
import { MeProvider, RequireSignIn } from './SignInGate';

// Mounts the gate in front of a few marker pages for its component test.
export function SignInGateStory() {
  return (
    <MeProvider>
      <Routes>
        <Route path="/sign-in" element={<p>Sign-in page</p>} />
        <Route path="/pending" element={<p>Pending page</p>} />
        <Route
          path="/recordings"
          element={
            <RequireSignIn>
              <p>Recordings page</p>
            </RequireSignIn>
          }
        />
        <Route
          path="/device-sign-in"
          element={
            <RequireSignIn allowPending>
              <p>Device page</p>
            </RequireSignIn>
          }
        />
      </Routes>
    </MeProvider>
  );
}
