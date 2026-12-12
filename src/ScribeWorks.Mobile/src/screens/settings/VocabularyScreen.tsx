import { Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { PhoneVocabularyRow, StoredVocabulary } from '../../core/vocabulary/types';
import { useServices } from '../../services/ServicesProvider';
import { Chip, Icon, space, Tappable, type, radius, size, useTheme, useToast } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { vocabularyHint } from './hintWording';
import { syncedLabel } from './syncedLabel';
import { TermEditSheet } from './TermEditSheet';
import { VocabularyRow } from './VocabularyRow';

type Filter = 'all' | 'mine' | 'server';
const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'mine', label: 'Mine' },
  { id: 'server', label: 'Server' },
];

// P11: the merged vocabulary on the phone. Server words are locked; your own can be edited. It shows the stored copy,
// refreshes it when it opens, and keeps the stored copy when the refresh fails.
export function VocabularyScreen() {
  const { colors } = useTheme();
  const toast = useToast();
  const { api, models, vocabularyStore, syncVocabulary } = useServices();
  const [vocabulary, setVocabulary] = useState<StoredVocabulary | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  // The sheet stays mounted so it can slide away; each opening gets a new key, so it starts from its own word.
  const [sheet, setSheet] = useState<{
    key: number;
    open: boolean;
    editing: PhoneVocabularyRow | 'new';
  } | null>(null);
  const opened = useRef(0);
  const openSheet = (editing: PhoneVocabularyRow | 'new') => {
    opened.current += 1;
    setSheet({ key: opened.current, open: true, editing });
  };
  const closeSheet = useCallback(() => setSheet((s) => (s ? { ...s, open: false } : s)), []);

  const reload = useCallback(async () => {
    setVocabulary(await vocabularyStore.load());
    setLoaded(true);
  }, [vocabularyStore]);

  useEffect(() => {
    let live = true;
    void (async () => {
      await reload();
      try {
        await syncVocabulary();
        if (live) setOffline(false);
      } catch {
        if (live) setOffline(true);
      }
      if (live) await reload();
    })();
    return () => {
      live = false;
    };
  }, [reload, syncVocabulary]);

  const save = async (writeAs: string, heardAs: string[]) => {
    const editing = sheet?.editing;
    if (
      editing === 'new' &&
      (vocabulary?.rows ?? []).some((row) => row.writeAs.toLowerCase() === writeAs.toLowerCase())
    ) {
      closeSheet();
      toast.show('Already added');
      return;
    }
    try {
      if (editing === 'new') {
        await api.addTerm({
          list: 'mine',
          writeAs,
          heardAs,
          note: null,
          source: 'typed',
          fromRecordingId: null,
          cleanUpRecordingIds: [],
        });
      } else if (editing) {
        // The phone doesn't edit notes, so it sends the one the list carries back unchanged.
        await api.updateTerm(editing.id, { writeAs, heardAs, note: editing.note });
      }
    } catch {
      throw new Error('The word was not saved. Check your connection and try again.');
    }
    closeSheet();
    try {
      await syncVocabulary();
      setOffline(false);
    } catch {
      setOffline(true);
    }
    await reload();
  };

  const needle = query.trim().toLowerCase();
  const rows = (vocabulary?.rows ?? []).filter(
    (row) =>
      (filter === 'all' || row.list === filter) &&
      (!needle ||
        row.writeAs.toLowerCase().includes(needle) ||
        row.heardAs.some((h) => h.toLowerCase().includes(needle))),
  );
  const synced = vocabulary ? syncedLabel(vocabulary.syncedAt) : null;

  // The word sheet sits beside the scroller, not in it, so it docks to the screen rather than to the list.
  return (
    <View
      style={[styles.page, { backgroundColor: colors.ground }]}
      testID={screenTestIds.vocabulary}
    >
      <ScrollView
        style={{ backgroundColor: colors.ground }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        testID="vocabulary-list"
      >
        <Stack.Screen
          options={{
            title: 'Vocabulary',
            headerRight: () => (
              <Tappable
                shape="icon"
                accessibilityRole="button"
                accessibilityLabel="Add a word"
                onPress={() => openSheet('new')}
              >
                <Text style={[type.screen, { color: colors.ink }]}>+</Text>
              </Tappable>
            ),
          }}
        />
        {offline ? (
          <Text style={[type.small, { color: colors.danger }]}>
            {"Couldn't reach the server. Showing the list from the last sync."}
          </Text>
        ) : null}

        <View
          style={[styles.search, { borderColor: colors.edgeStrong, backgroundColor: colors.panel }]}
        >
          <Icon name="search" color={colors.inkMuted} size={20} />
          <TextInput
            accessibilityLabel="Find a word"
            placeholder="Find a word"
            placeholderTextColor={colors.inkMuted}
            style={[type.body, styles.searchInput, { color: colors.ink }]}
            value={query}
            onChangeText={setQuery}
          />
        </View>
        <View style={styles.filters} testID="vocabulary-filters">
          {filters.map(({ id, label }) => (
            <Chip
              key={id}
              label={`${label} ${vocabulary?.counts[id] ?? 0}`}
              selected={filter === id}
              onPress={() => setFilter(id)}
            />
          ))}
          {synced ? (
            <Text
              testID="vocabulary-synced"
              numberOfLines={1}
              style={[type.small, styles.synced, { color: colors.inkMuted }]}
            >
              Synced {synced}
            </Text>
          ) : null}
        </View>

        {loaded && vocabulary === null ? (
          <Text style={[type.body, { color: colors.inkMuted }]}>
            No words yet. They appear here after the first sync.
          </Text>
        ) : (
          <View style={[styles.list, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
            {rows.map((row, i) => (
              <VocabularyRow
                key={row.id}
                row={row}
                last={i === rows.length - 1}
                onEdit={openSheet}
              />
            ))}
            {loaded && rows.length === 0 ? (
              <Text style={[type.body, styles.empty, { color: colors.inkMuted }]}>
                No words match.
              </Text>
            ) : null}
          </View>
        )}
        <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>
          Server words are set by an admin. Tap one of yours to edit it.{' '}
          {vocabularyHint(models.selectedId())}
        </Text>
      </ScrollView>

      {sheet ? (
        <TermEditSheet
          key={sheet.key}
          open={sheet.open}
          initial={sheet.editing === 'new' ? null : sheet.editing}
          onSave={save}
          onClose={closeSheet}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { padding: space.edge, gap: space.m },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    height: size.button,
    paddingHorizontal: space.m,
    borderWidth: 1,
    borderRadius: radius.control,
  },
  searchInput: { flex: 1, padding: 0 },
  filters: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  synced: { flex: 1, textAlign: 'right' },
  list: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  empty: { padding: space.l },
  note: { paddingHorizontal: space.xs },
});
