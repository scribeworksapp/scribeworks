/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PhoneVocabularyRow } from '../../core/vocabulary/types';
import { fonts, Icon, useTheme } from '../../theme';

function detailOf(row: PhoneVocabularyRow): string {
  const parts = [row.heardAs.length > 0 ? `heard as ${row.heardAs.join(', ')}` : 'spelling only'];
  if (row.locked && row.appliedLabel !== '0') parts.push(row.appliedLabel);
  if (row.overridesServer) parts.push('overrides server');
  return parts.join(' · ');
}

// One word of the merged list. The server's words are locked; tapping one of yours calls onEdit.
export function VocabularyRow({
  row,
  last,
  onEdit,
}: {
  row: PhoneVocabularyRow;
  last: boolean;
  onEdit: (row: PhoneVocabularyRow) => void;
}) {
  const { colors } = useTheme();
  const style = [styles.row, { borderColor: colors.edge }, last && styles.last];
  const body = (
    <>
      <View style={styles.grow}>
        <Text style={[styles.word, { color: colors.ink }]}>{row.writeAs}</Text>
        <Text style={[styles.detail, { color: colors.inkMuted }]}>{detailOf(row)}</Text>
      </View>
      {row.locked ? (
        <View
          testID="vocabulary-lock"
          accessible
          accessibilityLabel="Locked, set by an admin"
          style={[styles.pill, { borderColor: colors.edgeStrong }]}
        >
          <View testID="vocabulary-lock-icon">
            <Icon name="lock" color={colors.inkMuted} size={16} />
          </View>
          <Text style={[styles.pillText, { color: colors.inkMuted }]}>Server</Text>
        </View>
      ) : row.isNew ? (
        <View style={[styles.pill, { backgroundColor: colors.okSoft, borderColor: colors.okSoft }]}>
          <Text style={[styles.pillText, { color: colors.ok }]}>New</Text>
        </View>
      ) : (
        <Text style={[styles.count, { color: colors.inkMuted }]}>{row.appliedLabel}</Text>
      )}
    </>
  );
  if (row.locked) return <View style={style}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Edit ${row.writeAs}`}
      style={style}
      onPress={() => onEdit(row)}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  last: { borderBottomWidth: 0 },
  grow: { flex: 1 },
  word: { fontFamily: fonts.bold, fontSize: 18 },
  detail: { fontFamily: fonts.regular, fontSize: 15 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  pillText: { fontFamily: fonts.semibold, fontSize: 14 },
  count: { fontFamily: fonts.regular, fontSize: 15 },
});
