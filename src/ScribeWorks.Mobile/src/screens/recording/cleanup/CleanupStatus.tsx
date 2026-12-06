import { View } from 'react-native';
import type { CleanupAction, CleanupView } from '../../../core/cleanup/types';

export interface CleanupStatusProps {
  // Null while the view has not loaded.
  view: CleanupView | null;
  // The banner's action button was pressed.
  onAction: (action: CleanupAction) => void;
  // The mode menu (ModeSheet) should open.
  onPickMode: () => void;
}

// P12: the pill and the banner above the transcript.
// TODO: the pill, progress and banner replace this placeholder (hidden, so it takes no room yet).
export function CleanupStatus(props: CleanupStatusProps) {
  void props;
  return <View testID="cleanup-status" style={{ display: 'none' }} />;
}
