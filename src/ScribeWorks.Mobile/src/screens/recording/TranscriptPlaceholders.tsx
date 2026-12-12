import { StyleSheet, View } from 'react-native';
import { space, type, useTheme } from '../../theme';

// The widths (as a share of the line) of the placeholder bars, two per turn, as P4a draws them.
const placeholderWidths = ['92%', '68%', '86%', '42%', '94%', '78%', '70%', '88%', '62%', '84%'];

// Grey bars at the transcript line height, drawn until the recording loads (P4a, and P13's first frame).
export function TranscriptPlaceholders() {
  const { colors } = useTheme();
  return (
    <View style={styles.placeholders} testID="transcript-placeholders">
      {placeholderWidths.map((width, i) => (
        <View
          key={i}
          style={[
            styles.bar,
            { width: width as `${number}%`, backgroundColor: colors.edge },
            i % 2 === 0 && styles.turnGap,
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  placeholders: { paddingTop: space.s },
  // p4a-first-frame: 12 dp bars, one line (22 dp) apart.
  bar: { height: 12, borderRadius: 6, marginBottom: type.transcript.lineHeight - 12 },
  turnGap: { marginTop: space.m },
});
