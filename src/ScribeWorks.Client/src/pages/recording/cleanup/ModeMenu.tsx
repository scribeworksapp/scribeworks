import type { CleanupView } from '../../../api/cleanupTypes';
import { cleanupTestIds } from './testIds';

export type ModeMenuProps = {
  cleanup: CleanupView;
  recordingId: string;
  variant: 'header' | 'banner';
};

// TODO: the menu that cleans this recording up again in a chosen mode.
export function ModeMenu(props: ModeMenuProps) {
  void props;
  return <div data-testid={cleanupTestIds.modeMenu} hidden />;
}
