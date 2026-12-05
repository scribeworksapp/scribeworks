import { MeProvider } from '../../SignInGate';
import { LiveStoryHost } from '../../test-support/liveInStory';
import { SettingsPage } from '../SettingsPage';

// Mounts Settings with /api/me and a live connection for the People section's component test.
export function PeopleSectionStory() {
  return (
    <MeProvider>
      <LiveStoryHost>
        <SettingsPage />
      </LiveStoryHost>
    </MeProvider>
  );
}
