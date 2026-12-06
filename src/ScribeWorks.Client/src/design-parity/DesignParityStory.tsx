import { AppRoutes } from '../AppRoutes';
import { ToastProvider } from '../components/Toast';
import { MeProvider } from '../SignInGate';

// The app's real route table and Shell, for the design-parity screenshots. The harness supplies the router.
export function DesignParityStory() {
  return (
    <MeProvider>
      {/* The app's root has a ToastProvider (main.tsx); the clean-up and vocabulary controls need it. */}
      <ToastProvider>
        <AppRoutes />
      </ToastProvider>
    </MeProvider>
  );
}
