import { useLocation } from 'react-router-dom';
import { AppRoutes } from './AppRoutes';
import { MeProvider } from './SignInGate';

function Where() {
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

// Mounts the app's real route table with /api/me read from the network, and shows where the router ended up.
export function AppRoutesStory() {
  return (
    <MeProvider>
      <AppRoutes />
      <Where />
    </MeProvider>
  );
}
