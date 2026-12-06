import { useLocation } from 'react-router-dom';
import { AppRoutes } from './AppRoutes';
import { ToastProvider } from './components/Toast';
import { MeProvider } from './SignInGate';

function Where() {
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

// Mounts the app's real route table with /api/me read from the network, and shows where the router ended up.
export function AppRoutesStory() {
  return (
    <MeProvider>
      {/* The app's root has a ToastProvider (main.tsx); the clean-up and vocabulary controls need it. */}
      <ToastProvider>
        <AppRoutes />
        <Where />
      </ToastProvider>
    </MeProvider>
  );
}
