import { View } from 'react-native';
import type { CleanupMode, CleanupView } from '../../../core/cleanup/types';

export interface ModeSheetProps {
  open: boolean;
  view: CleanupView | null;
  onPick: (mode: CleanupMode) => void;
  onClose: () => void;
}

// P12: the sheet that runs clean-up again in another mode.
// TODO: the three-mode sheet replaces this placeholder.
export function ModeSheet(props: ModeSheetProps) {
  void props;
  return <View testID="cleanup-mode-sheet" style={{ display: 'none' }} />;
}
