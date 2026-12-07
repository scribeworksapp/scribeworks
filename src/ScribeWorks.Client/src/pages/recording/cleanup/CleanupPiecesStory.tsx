import { ToastProvider } from '../../../components/Toast';
import type { CleanupView } from '../../../api/cleanupTypes';
import { CleanupCard } from './CleanupCard';
import { CleanupDownloads } from './CleanupDownloads';
import { ModeMenu } from './ModeMenu';

export type PiecesPart =
  'card' | 'menu-header' | 'menu-banner' | 'downloads-menu' | 'downloads-card';

// Mounts one of the W2 pieces under a toast provider, for the component tests.
export function CleanupPiecesStory({
  part,
  cleanup,
  recordingId = 'rec-1',
  canRun = true,
}: {
  part: PiecesPart;
  cleanup: CleanupView;
  recordingId?: string;
  canRun?: boolean;
}) {
  return (
    <ToastProvider>
      {part === 'card' && (
        <CleanupCard cleanup={cleanup} recordingId={recordingId} canRun={canRun} />
      )}
      {part === 'menu-header' && (
        <ModeMenu cleanup={cleanup} recordingId={recordingId} variant="header" />
      )}
      {part === 'menu-banner' && (
        <ModeMenu cleanup={cleanup} recordingId={recordingId} variant="banner" />
      )}
      {part === 'downloads-menu' && (
        <div role="menu">
          <CleanupDownloads recordingId={recordingId} cleanup={cleanup} variant="menu" />
        </div>
      )}
      {part === 'downloads-card' && (
        <dl>
          <CleanupDownloads recordingId={recordingId} cleanup={cleanup} variant="card" />
        </dl>
      )}
    </ToastProvider>
  );
}
