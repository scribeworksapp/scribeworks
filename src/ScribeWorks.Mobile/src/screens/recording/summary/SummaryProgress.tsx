import { StyleSheet, Text, View } from 'react-native';
import type { SummaryCard } from '../../../core/summary/types';
import { fonts, useTheme } from '../../../theme';

// P11: a summary still being made. The parts are words and ticks, never colour alone.
export function SummaryProgress({ card }: { card: SummaryCard }) {
  const { colors } = useTheme();
  const total = card.partsTotal ?? 0;
  const done = card.partsDone ?? 0;
  return (
    <View style={styles.root} testID="summary-progress">
      <Text style={[styles.label, { color: colors.ink }]}>{card.stateLabel}</Text>
      {card.stateDetail && (
        <Text style={[styles.body, { color: colors.inkMuted }]}>{card.stateDetail}</Text>
      )}
      {total > 1 && (
        <View style={styles.parts}>
          {Array.from({ length: total }, (_, i) => (
            <Text key={i} style={[styles.part, { color: i < done ? colors.ink : colors.inkMuted }]}>
              {i < done ? `Part ${i + 1} ✓` : `Part ${i + 1}`}
            </Text>
          ))}
        </View>
      )}
      {total > 1 && (
        <Text style={[styles.body, { color: colors.inkMuted }]}>
          {`This recording is long, so the server summarises it in ${total} parts and then combines them. You can read the transcript while you wait.`}
        </Text>
      )}
      <Text style={[styles.body, { color: colors.inkMuted }]}>
        {"Summaries are made on your server, not on this phone. Closing the app doesn't stop it."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  label: { fontSize: 20, lineHeight: 26, fontFamily: fonts.bold },
  body: { fontSize: 16, lineHeight: 22, fontFamily: fonts.regular },
  parts: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  part: { fontSize: 15, lineHeight: 20, fontFamily: fonts.semibold },
});
