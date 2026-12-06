import { MeProvider } from '../../../SignInGate';
import { ShareButton } from '../ShareButton';

// Mounts the Share button with /api/me, for the dialog's component test.
export function ShareDialogStory() {
  return (
    <MeProvider>
      <ShareButton recordingId="r1" title="Candidate interview, backend" />
    </MeProvider>
  );
}
