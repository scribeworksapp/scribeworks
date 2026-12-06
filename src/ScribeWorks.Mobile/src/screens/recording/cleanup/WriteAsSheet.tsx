import { View } from 'react-native';
import type { TranscriptLine } from './LineActions';

export interface WriteAsSheetProps {
  // The line the person long-pressed, which prefills the heard-as field. Null when the sheet is closed.
  line: TranscriptLine | null;
  serverId: string | undefined;
  onClose: () => void;
}

// P13: the Write as sheet: heard as, write as, and the other recordings it would fix.
// TODO: the sheet replaces this placeholder; it calls api.addTerm and api.getAffected.
export function WriteAsSheet(props: WriteAsSheetProps) {
  void props;
  return <View testID="write-as-sheet" style={{ display: 'none' }} />;
}
