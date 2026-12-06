import type { ReactNode } from 'react';
import type { CleanupView } from '../../../api/cleanupTypes';
import { cleanupTestIds } from './testIds';

export type CleanupBannerProps = {
  cleanup: CleanupView;
  recordingId: string;
  isAdmin: boolean;
  // The rendered ModeMenu (variant 'banner'), for the banners that offer to clean up.
  modeMenu: ReactNode;
  onShowChanges: () => void;
};

// TODO: the banner for cleanup.banner: its text, its action and the mode menu.
export function CleanupBanner(props: CleanupBannerProps) {
  void props;
  return <div data-testid={cleanupTestIds.banner} hidden />;
}
