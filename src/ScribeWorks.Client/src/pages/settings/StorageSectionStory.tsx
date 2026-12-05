import { MeProvider } from '../../SignInGate';
import { LiveStoryHost } from '../../test-support/liveInStory';
import { StorageSection } from './StorageSection';

// Mounts the Storage section with /api/me for its component test, with a fake live connection on window.__live.
export function StorageSectionStory() {
  return (
    <MeProvider>
      <LiveStoryHost>
        <StorageSection />
      </LiveStoryHost>
    </MeProvider>
  );
}
