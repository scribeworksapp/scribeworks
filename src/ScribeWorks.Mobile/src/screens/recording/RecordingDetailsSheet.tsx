import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, useTheme } from '../../theme';

export interface RecordingDetailsSheetProps {
  // Absent when the recording isn't on the server, so there is no AI part.
  serverId?: string;
  transcribed: { deviceLabel: string; modelLabel: string; whenLabel: string };
  onClose: () => void;
}

// P10: a recording's details sheet, opened from the ⋯ menu's Details item.
// TODO: replace with the real sheet (the transcribed-on lines and the AI card from ai.getRecordingAi).
export function RecordingDetailsSheet({ transcribed, onClose }: RecordingDetailsSheetProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.sheet} testID="recording-details">
      <Text style={[styles.text, { color: colors.ink }]}>
        {`Transcribed on ${transcribed.deviceLabel} with ${transcribed.modelLabel}, ${transcribed.whenLabel}`}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Close details" onPress={onClose}>
        <Text style={[styles.text, { color: colors.signalText }]}>Close</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: 16, gap: 8 },
  text: { fontFamily: fonts.regular, fontSize: 16 },
});
