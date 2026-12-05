import { MeProvider } from '../../SignInGate';
import { StorageSection } from './StorageSection';

// Mounts the Storage section with /api/me for its component test.
export function StorageSectionStory() {
  return (
    <MeProvider>
      <StorageSection />
    </MeProvider>
  );
}
