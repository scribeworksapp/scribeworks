/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-modal, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import * as Clipboard from 'expo-clipboard';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, useTheme } from '../../../theme';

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
  const insets = useSafeAreaInsets();
  if (!line) return null;

  const copy = async () => {
    await Clipboard.setStringAsync(line.text);
    onClose();
  };

  const actions: { key: string; label: string; run: () => void }[] = [
    { key: 'copy', label: 'Copy line', run: () => void copy() },
    { key: 'add', label: 'Add to vocabulary', run: () => onWriteAs({ ...line, intent: 'add' }) },
    { key: 'write-as', label: 'Write as…', run: () => onWriteAs({ ...line, intent: undefined }) },
  ];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop} testID="line-actions">
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.panel,
              borderColor: colors.edge,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <Text numberOfLines={2} style={[styles.quote, { color: colors.inkMuted }]}>
            {line.text}
          </Text>
          {actions.map((action) => (
            <Pressable
              key={action.key}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              style={[styles.action, { borderColor: colors.edge }]}
              onPress={action.run}
            >
              <Text style={[styles.label, { color: colors.ink }]}>{action.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1 },
  quote: { fontFamily: fonts.regular, fontSize: 16, padding: 20, paddingBottom: 12 },
  action: { minHeight: 56, justifyContent: 'center', paddingHorizontal: 20, borderTopWidth: 1 },
  label: { fontFamily: fonts.medium, fontSize: 18 },
});
