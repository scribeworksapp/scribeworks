import { MeProvider } from '../../SignInGate';
import { SettingsPage } from '../SettingsPage';

// Mounts Settings with /api/me for the People section's component test.
export function PeopleSectionStory() {
  return (
    <MeProvider>
      <SettingsPage />
    </MeProvider>
  );
}
