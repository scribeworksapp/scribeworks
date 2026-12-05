import { Route, Routes } from 'react-router-dom';
import { Shell } from './Shell';
import { MeProvider } from './SignInGate';

// Mounts Shell alone (with /api/me) for its component test.
export function ShellStory() {
  return (
    <MeProvider>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<p>Page body</p>} />
        </Route>
      </Routes>
    </MeProvider>
  );
}
