import type { CleanupView } from '../../../api/cleanupTypes';
import { cleanupTestIds } from './testIds';

export type CleanupPillProps = { cleanup: CleanupView };

// TODO: the status pill showing cleanup.pillLabel in the transcript header.
export function CleanupPill(props: CleanupPillProps) {
  void props;
  return <div data-testid={cleanupTestIds.pill} hidden />;
}
