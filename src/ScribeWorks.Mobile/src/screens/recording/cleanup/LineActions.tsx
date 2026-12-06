import { View } from 'react-native';

// The transcript line a long press landed on.
export interface TranscriptLine {
  index: number;
  startMs: number;
  text: string;
}

export interface LineActionsProps {
  // Null while no line is chosen.
  line: TranscriptLine | null;
  // The recording's server id; undefined until it is uploaded.
  serverId: string | undefined;
  // Write as was chosen: the caller closes this sheet and opens WriteAsSheet with the line.
  onWriteAs: (line: TranscriptLine) => void;
  onClose: () => void;
}

// P12: the action sheet of a long-pressed transcript line: Copy line, Add to vocabulary, Write as (D20).
// TODO: the sheet replaces this placeholder; Write as opens WriteAsSheet.
export function LineActions(props: LineActionsProps) {
  void props;
  return <View testID="line-actions" style={{ display: 'none' }} />;
}
