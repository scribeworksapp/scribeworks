import type { CleanupView } from '../../../api/cleanupTypes';
import { cleanupTestIds } from './testIds';

export type CleanupCardProps = { cleanup: CleanupView; recordingId: string };

// TODO: the Clean-up card of the side panel: cleanup.card and the mode menu.
export function CleanupCard(props: CleanupCardProps) {
  void props;
  return <div data-testid={cleanupTestIds.card} hidden />;
}
