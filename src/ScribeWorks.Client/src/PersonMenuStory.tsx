import { Route, Routes } from 'react-router-dom';
import { Shell } from './Shell';
import { MeProvider } from './SignInGate';

// Mounts Shell (which holds the person menu) with a sign-in page to land on, for the person menu's component test.
export function PersonMenuStory() {
  return (
    <MeProvider>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<p>Page body</p>} />
        </Route>
        <Route path="/sign-in" element={<p>Sign-in page</p>} />
      </Routes>
    </MeProvider>
  );
}
