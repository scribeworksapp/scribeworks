import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  groupHref,
  settingsGroups,
  useVisibleSections,
  type SettingsGroup,
} from '../../settings/registry';
import { allSearchEntries, searchSettings, type IndexedEntry } from '../../settings/search';
import { Icon, Tappable, radius, space, type, useTheme } from '../../theme';
import { HighlightedText } from './HighlightedText';
import { SettingsGroupList } from './SettingsGroupList';

function groupOf(entry: IndexedEntry): SettingsGroup | undefined {
  return settingsGroups.find((g) => g.id === entry.group);
}

function ResultBody({ entry, query }: { entry: IndexedEntry; query: string }) {
  const { colors } = useTheme();
  const { Row } = entry;
  return (
    <View style={styles.body}>
      {Row ? (
        // The row draws its own title, description and switch, so the switch works in place. It also brings its own side
        // padding, taken off here so it lines up with the other results.
        <View style={styles.row}>
          <Row />
        </View>
      ) : (
        <HighlightedText text={entry.title} query={query} style={type.body} />
      )}
      <Text style={[type.meta, styles.path, { color: colors.inkFaint }]}>{entry.path}</Text>
    </View>
  );
}

function Result({ entry, query }: { entry: IndexedEntry; query: string }) {
  const router = useRouter();
  const { colors } = useTheme();
  const group = groupOf(entry);
  const tile = (
    <View style={[styles.tile, { backgroundColor: colors.ground, borderColor: colors.edge }]}>
      {group ? <Icon name={group.icon} color={colors.inkDim} size={20} /> : null}
    </View>
  );
  if (entry.Row) {
    return (
      <View testID={`search-result-${entry.rowId}`} style={styles.result}>
        {tile}
        <ResultBody entry={entry} query={query} />
      </View>
    );
  }
  return (
    <Tappable
      shape="row"
      testID={`search-result-${entry.rowId}`}
      accessibilityRole="button"
      accessibilityLabel={`${entry.title}, ${entry.path}`}
      onPress={() => router.push(groupHref(entry.group, entry.rowId) as never)}
      style={styles.result}
      pressedStyle={{ backgroundColor: colors.edge }}
    >
      {tile}
      <ResultBody entry={entry} query={query} />
      <Icon name="forward" color={colors.inkFaint} size={20} />
    </Tappable>
  );
}

// The results of a settings search: a count line, then each matching row under its path. With no match, a line saying
// so and the group list.
export function SettingsSearchResults({ query }: { query: string }) {
  const { colors } = useTheme();
  const visible = useVisibleSections();
  const matches = useMemo(() => searchSettings(query, allSearchEntries(visible)), [query, visible]);
  if (matches.length === 0) {
    return (
      <View testID="settings-search-empty">
        <Text style={[type.small, styles.count, { color: colors.inkMuted }]}>
          Nothing called that
        </Text>
        <SettingsGroupList />
      </View>
    );
  }
  return (
    <View testID="settings-search-results">
      <Text
        testID="settings-search-count"
        style={[type.small, styles.count, { color: colors.inkMuted }]}
      >
        {matches.length === 1 ? '1 setting' : `${matches.length} settings`}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        {matches.map((entry, i) => (
          <View
            key={`${entry.section}:${entry.rowId}`}
            style={i > 0 ? [styles.divider, { borderColor: colors.edge }] : undefined}
          >
            <Result entry={entry} query={query} />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  count: { paddingTop: space.l, paddingBottom: space.s },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
  },
  tile: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1 },
  row: { marginHorizontal: -space.l },
  path: { paddingTop: 2 },
});
