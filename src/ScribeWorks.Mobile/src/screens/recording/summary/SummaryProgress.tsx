import { StyleSheet, Text, View } from 'react-native';
import type { SummaryCard } from '../../../core/summary/types';
import { space, StatusLine, type, useTheme } from '../../../theme';

// P11: a summary still being made, as one status line with its progress, and the note that the server does the work.
export function SummaryProgress({ card }: { card: SummaryCard }) {
  const { colors } = useTheme();
  const total = card.partsTotal ?? 0;
  const done = card.partsDone ?? 0;
  const detail = card.stateDetail ?? card.template?.name;
  return (
    <View style={styles.root} testID="summary-progress">
      <StatusLine
        testID="summary-status"
        text={detail ? `${card.stateLabel} · ${detail}` : card.stateLabel}
        progress={total > 1 ? done / total : undefined}
      />
      <Text style={[styles.body, { color: colors.inkMuted }]}>
        {"Summaries are made on your server, not on this phone. Closing the app doesn't stop it."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.m },
  body: { ...type.small },
});
