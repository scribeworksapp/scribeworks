import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { groupHref, settingsGroups, type SettingsGroup } from '../../settings/registry';
import { chromeText, fonts, Icon, radius, Tappable, space, type, useTheme } from '../../theme';

function GroupRow({ group, last }: { group: SettingsGroup; last: boolean }) {
  const router = useRouter();
  const { colors } = useTheme();
  const summary = group.useSummary();
  return (
    <Tappable
      shape="row"
      testID={`settings-group-${group.id}`}
      accessibilityRole="button"
      accessibilityLabel={summary.text ? `${group.title}, ${summary.text}` : group.title}
      onPress={() => router.push(groupHref(group.id) as never)}
      style={[styles.row, !last && { borderBottomWidth: 1, borderBottomColor: colors.edge }]}
      pressedStyle={{ backgroundColor: colors.edge }}
    >
      <View style={[styles.tile, { backgroundColor: colors.ground, borderColor: colors.edge }]}>
        <Icon name={group.icon} color={colors.ink} size={22} />
      </View>
      <View style={styles.text}>
        <Text
          numberOfLines={1}
          style={[type.body, { fontFamily: fonts.bold, color: colors.ink }]}
          {...chromeText}
        >
          {group.title}
        </Text>
        {/* Empty until the read lands: a zero-width line keeps the row's height, so it never grows with its summary. */}
        <Text
          testID={`settings-group-${group.id}-summary`}
          numberOfLines={1}
          style={[
            type.small,
            { color: summary.needsAction ? colors.danger : colors.inkMuted },
            summary.needsAction && { fontFamily: fonts.semibold },
          ]}
        >
          {summary.text || '\u200b'}
        </Text>
      </View>
      <Icon name="forward" color={colors.inkMuted} size={20} />
    </Tappable>
  );
}

// The settings groups, each with its summary line (red when it needs action), then About & help on its own card. The
// account group has its card instead of a row.
export function SettingsGroupList() {
  const { colors } = useTheme();
  const card = { backgroundColor: colors.panel, borderColor: colors.edge };
  const groups = settingsGroups.filter((g) => g.id !== 'account' && g.id !== 'about');
  const about = settingsGroups.filter((g) => g.id === 'about');
  return (
    <View testID="settings-group-list" style={styles.list}>
      <View style={[styles.card, card]}>
        {groups.map((group, i) => (
          <GroupRow key={group.id} group={group} last={i === groups.length - 1} />
        ))}
      </View>
      <View testID="settings-about-card" style={[styles.card, card]}>
        {about.map((group) => (
          <GroupRow key={group.id} group={group} last />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.l, paddingTop: space.l },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 58,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
  },
  tile: {
    width: 40,
    height: 40,
    borderRadius: radius.control,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, justifyContent: 'center' },
});
