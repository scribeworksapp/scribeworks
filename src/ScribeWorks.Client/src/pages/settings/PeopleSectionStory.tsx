import { ToastProvider } from '../../components/Toast';
import { MeProvider } from '../../SignInGate';
import { LiveStoryHost } from '../../test-support/liveInStory';
import { SettingsPage } from '../SettingsPage';

// Mounts Settings with /api/me and a live connection for the People section's component test.
export function PeopleSectionStory() {
  return (
    <MeProvider>
      <LiveStoryHost>
        {/* The app's root has a ToastProvider (main.tsx); the clean-up and vocabulary controls need it. */}
        <ToastProvider>
          <SettingsPage />
        </ToastProvider>
      </LiveStoryHost>
    </MeProvider>
  );
}
