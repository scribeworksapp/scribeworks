import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { groupHref, settingsGroups, type SettingsGroup } from '../../settings/registry';
import { ListRow, radius, space, useTheme } from '../../theme';

function GroupRow({ group }: { group: SettingsGroup }) {
  const router = useRouter();
  const summary = group.useSummary();
  return (
    <ListRow
      testID={`settings-group-${group.id}`}
      title={group.title}
      detail={summary.text || undefined}
      icon={group.icon}
      chevron
      onPress={() => router.push(groupHref(group.id) as never)}
    />
  );
}

// TODO: draw the summary lines in red when a group needs action, with the mock-up's icon tiles and dividers.
// The settings groups, each with its summary line, then About & help on its own. The account group has its card.
export function SettingsGroupList() {
  const { colors } = useTheme();
  const card = { backgroundColor: colors.panel, borderColor: colors.edge };
  const groups = settingsGroups.filter((g) => g.id !== 'account' && g.id !== 'about');
  const about = settingsGroups.filter((g) => g.id === 'about');
  return (
    <View testID="settings-group-list" style={styles.list}>
      <View style={[styles.card, card]}>
        {groups.map((group) => (
          <GroupRow key={group.id} group={group} />
        ))}
      </View>
      <View style={[styles.card, card]}>
        {about.map((group) => (
          <GroupRow key={group.id} group={group} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.l, paddingTop: space.l },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
});
