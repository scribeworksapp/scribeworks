import { StyleSheet, Text, View } from 'react-native';
import type { PhoneVocabularyRow } from '../../core/vocabulary/types';
import {
  chromeText,
  fonts,
  Icon,
  radius,
  size,
  space,
  Tappable,
  type,
  useTheme,
} from '../../theme';

function detailOf(row: PhoneVocabularyRow): string {
  const parts = [row.heardAs.length > 0 ? `heard as ${row.heardAs.join(', ')}` : 'spelling only'];
  if (row.locked && row.appliedLabel !== '0') parts.push(row.appliedLabel);
  if (row.overridesServer) parts.push('overrides server');
  return parts.join(' · ');
}

// The right edge of a row: the lock pill for a server word, "New", or how often the word was applied.
function Trailing({ row }: { row: PhoneVocabularyRow }) {
  const { colors } = useTheme();
  if (row.locked) {
    return (
      <View
        testID="vocabulary-lock"
        accessible
        accessibilityLabel="Locked, set by an admin"
        style={[styles.pill, { borderColor: colors.edgeStrong }]}
      >
        <View testID="vocabulary-lock-icon">
          <Icon name="lock" color={colors.inkMuted} size={14} />
        </View>
        <Text {...chromeText} style={[type.caption, { color: colors.inkMuted }]}>
          Server
        </Text>
      </View>
    );
  }
  if (row.isNew) {
    return (
      <View style={[styles.pill, { backgroundColor: colors.okSoft, borderColor: colors.okSoft }]}>
        <Text {...chromeText} style={[type.caption, { color: colors.ok }]}>
          New
        </Text>
      </View>
    );
  }
  return <Text style={[type.small, { color: colors.inkMuted }]}>{row.appliedLabel}</Text>;
}

// One word of the merged list (P7): 58 high, the word in bold over what it is heard as. The server's words are locked;
// tapping one of yours calls onEdit.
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
  const frame = [styles.row, { borderColor: colors.edge }, last && styles.last];
  const body = (
    <>
      <View style={styles.text}>
        <Text numberOfLines={1} style={[type.body, { color: colors.ink, fontFamily: fonts.bold }]}>
          {row.writeAs}
        </Text>
        <Text numberOfLines={1} style={[type.small, { color: colors.inkMuted }]}>
          {detailOf(row)}
        </Text>
      </View>
      <Trailing row={row} />
    </>
  );
  // A list this build doesn't know is shown but not editable.
  if (row.locked || row.list === 'unknown') return <View style={frame}>{body}</View>;
  return (
    <Tappable
      shape="row"
      accessibilityRole="button"
      accessibilityLabel={`Edit ${row.writeAs}`}
      style={frame}
      pressedStyle={{ backgroundColor: colors.edge }}
      onPress={() => onEdit(row)}
    >
      {body}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    height: size.listRow2,
    paddingHorizontal: space.l,
    borderBottomWidth: 1,
  },
  text: { flex: 1 },
  last: { borderBottomWidth: 0 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.m,
    paddingVertical: space.xs,
  },
});
