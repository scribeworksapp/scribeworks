import { StyleSheet, Text, View } from 'react-native';
import { space, type, useTheme } from '../../theme';

// The widths (as a share of the line) of the placeholder bars, two per turn, as P4a draws them.
const placeholderWidths = ['92%', '68%', '86%', '42%', '94%', '78%', '70%', '88%', '62%', '84%'];
// Bars while a server writes the transcript: one run of lines, with no turns, and a note under them.
const serverBars = 8;

export interface TranscriptPlaceholdersProps {
  // The note under the bars. Giving it draws the bars as lines of one run, not as turns.
  note?: string;
}

// Grey bars at the transcript line height, drawn until the recording loads (P4a, and P13's first frame) and while the
// server writes the lines.
export function TranscriptPlaceholders({ note }: TranscriptPlaceholdersProps) {
  const { colors } = useTheme();
  const widths = note ? placeholderWidths.slice(0, serverBars) : placeholderWidths;
  return (
    <View style={styles.placeholders} testID="transcript-placeholders">
      {widths.map((width, i) => (
        <View
          key={i}
          style={[
            styles.bar,
            { width: width as `${number}%`, backgroundColor: colors.edge },
            !note && i % 2 === 0 && styles.turnGap,
          ]}
        />
      ))}
      {note ? (
        <Text
          testID="transcript-placeholders-note"
          style={[styles.note, { color: colors.inkMuted }]}
        >
          {note}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  placeholders: { paddingTop: space.s },
  // p4a-first-frame: 12 dp bars, one line (22 dp) apart.
  bar: { height: 12, borderRadius: 6, marginBottom: type.transcript.lineHeight - 12 },
  turnGap: { marginTop: space.m },
  note: { ...type.body, paddingTop: space.s },
});
