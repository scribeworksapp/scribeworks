import * as Clipboard from 'expo-clipboard';
import { StyleSheet, Text } from 'react-native';
import { BottomSheet, SheetRow, space, type, useTheme } from '../../../theme';

// The transcript line a long press landed on.
export interface TranscriptLine {
  index: number;
  startMs: number;
  text: string;
  // Set when the person chose Add to vocabulary: WriteAsSheet then starts with heard as empty and the line as the
  // word to write. Left out for Write as.
  intent?: 'add';
}

export interface LineActionsProps {
  // Null while no line is chosen.
  line: TranscriptLine | null;
  // The recording's server id; undefined until it is uploaded.
  serverId: string | undefined;
  // Add to vocabulary or Write as was chosen: the caller closes this sheet and opens WriteAsSheet with the line.
  onWriteAs: (line: TranscriptLine) => void;
  onClose: () => void;
}

// P12: the action sheet of a long-pressed transcript line: Copy line, Add to vocabulary, Write as (D20).
export function LineActions({ line, onWriteAs, onClose }: LineActionsProps) {
  const { colors } = useTheme();

  const copy = async () => {
    if (!line) return;
    await Clipboard.setStringAsync(line.text);
    onClose();
  };

  return (
    <BottomSheet open={line !== null} onClose={onClose} testID="line-actions" scroll>
      {line && (
        <>
          <Text numberOfLines={2} style={[type.small, styles.quote, { color: colors.inkMuted }]}>
            {line.text}
          </Text>
          <SheetRow icon="copy" label="Copy line" onPress={() => void copy()} />
          <SheetRow
            icon="bookmark"
            label="Add to vocabulary"
            onPress={() => onWriteAs({ ...line, intent: 'add' })}
          />
          <SheetRow
            icon="edit"
            label="Write as…"
            onPress={() => onWriteAs({ ...line, intent: undefined })}
          />
        </>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  quote: { paddingHorizontal: space.edge, paddingBottom: space.s },
});
