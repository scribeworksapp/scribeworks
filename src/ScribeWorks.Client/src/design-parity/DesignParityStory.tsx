import { AppRoutes } from '../AppRoutes';
import { MeProvider } from '../SignInGate';

// The app's real route table and Shell, for the design-parity screenshots. The harness supplies the router.
export function DesignParityStory() {
  return (
    <MeProvider>
      <AppRoutes />
    </MeProvider>
  );
}
