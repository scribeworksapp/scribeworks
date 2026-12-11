/* eslint-disable scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { StyleSheet, Text, View } from 'react-native';
import type { SummaryCard } from '../../../core/summary/types';
import { fonts, useTheme } from '../../../theme';

// P11: a summary still being made, in a card. The parts are numbers and ticks, never colour alone.
export function SummaryProgress({ card }: { card: SummaryCard }) {
  const { colors } = useTheme();
  const total = card.partsTotal ?? 0;
  const done = card.partsDone ?? 0;
  return (
    <View
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID="summary-progress"
    >
      <View style={styles.headline}>
        <View style={[styles.state, { backgroundColor: colors.infoSoft }]}>
          <Text style={[styles.stateText, { color: colors.info }]}>{card.stateLabel}</Text>
        </View>
        {(card.stateDetail ?? card.template?.name) && (
          <Text style={[styles.template, { color: colors.inkMuted }]}>
            {card.stateDetail ?? card.template?.name}
          </Text>
        )}
      </View>
      {total > 1 && (
        <View style={styles.parts}>
          {Array.from({ length: total }, (_, i) => {
            const isDone = i < done;
            const current = i === done;
            const tone = isDone
              ? { bg: colors.okSoft, fg: colors.ok, border: colors.okSoft }
              : current
                ? { bg: colors.infoSoft, fg: colors.info, border: colors.info }
                : { bg: colors.panel, fg: colors.inkMuted, border: colors.edgeStrong };
            return (
              <View
                key={i}
                accessible
                accessibilityLabel={`Part ${i + 1}${isDone ? ' done' : current ? ' in progress' : ''}`}
                style={[styles.part, { backgroundColor: tone.bg, borderColor: tone.border }]}
              >
                <Text style={[styles.partText, { color: tone.fg }]}>
                  {isDone ? `${i + 1} ✓` : `${i + 1}`}
                </Text>
              </View>
            );
          })}
        </View>
      )}
      {total > 1 && (
        <Text style={[styles.long, { color: colors.ink }]}>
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
  root: { gap: 14, borderWidth: 1, borderRadius: 18, padding: 16 },
  headline: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 4,
  },
  state: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4 },
  stateText: { fontSize: 16, lineHeight: 22, fontFamily: fonts.bold },
  template: { fontSize: 16, lineHeight: 22, fontFamily: fonts.regular },
  body: { fontSize: 16, lineHeight: 22, fontFamily: fonts.regular },
  long: { fontSize: 18, lineHeight: 26, fontFamily: fonts.regular },
  parts: { flexDirection: 'row', gap: 8 },
  part: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 10,
    paddingVertical: 8,
  },
  partText: { fontSize: 16, lineHeight: 20, fontFamily: fonts.bold },
});
