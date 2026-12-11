/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { PhoneVocabularyRow, StoredVocabulary } from '../../core/vocabulary/types';
import { useServices } from '../../services/ServicesProvider';
import { fonts, useTheme } from '../../theme';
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
  const { api, models, vocabularyStore, syncVocabulary } = useServices();
  const [vocabulary, setVocabulary] = useState<StoredVocabulary | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<PhoneVocabularyRow | 'new' | null>(null);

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
    setEditing(null);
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

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      testID={screenTestIds.vocabulary}
    >
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add a word"
          onPress={() => setEditing('new')}
        >
          <Text style={[styles.plus, { color: colors.signal }]}>+</Text>
        </Pressable>
      </View>

      <View style={[styles.hint, { backgroundColor: colors.infoSoft }]}>
        <Text style={[styles.hintTitle, { color: colors.info }]}>How it is used</Text>
        <Text style={[styles.hintText, { color: colors.info }]}>
          {vocabularyHint(models.selectedId())}
          {synced ? ` Synced ${synced}.` : ''}
        </Text>
      </View>
      {offline ? (
        <Text style={{ color: colors.danger }}>
          {"Couldn't reach the server. Showing the list from the last sync."}
        </Text>
      ) : null}

      <TextInput
        accessibilityLabel="Find a word"
        placeholder="Find a word"
        placeholderTextColor={colors.inkMuted}
        style={[
          styles.search,
          { color: colors.ink, borderColor: colors.edgeStrong, backgroundColor: colors.panel },
        ]}
        value={query}
        onChangeText={setQuery}
      />
      <View style={styles.filters}>
        {filters.map(({ id, label }) => {
          const on = filter === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={label}
              style={[
                styles.chip,
                { borderColor: colors.edgeStrong },
                on && { backgroundColor: colors.ink, borderColor: colors.ink },
              ]}
              onPress={() => setFilter(id)}
            >
              <Text
                style={{
                  color: on ? colors.ground : colors.inkMuted,
                  fontFamily: fonts.bold,
                  fontSize: 16,
                }}
              >
                {label} {vocabulary?.counts[id] ?? 0}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loaded && vocabulary === null ? (
        <Text style={{ color: colors.inkMuted }}>
          No words yet. They appear here after the first sync.
        </Text>
      ) : (
        <View style={[styles.list, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          {rows.map((row, i) => (
            <VocabularyRow
              key={row.id}
              row={row}
              last={i === rows.length - 1}
              onEdit={setEditing}
            />
          ))}
          {loaded && rows.length === 0 ? (
            <Text style={[styles.empty, { color: colors.inkMuted }]}>No words match.</Text>
          ) : null}
        </View>
      )}
      <Text style={[styles.note, { color: colors.inkMuted }]}>
        Server words are set by an admin. Tap one of yours to edit it.
      </Text>

      {editing ? (
        <TermEditSheet
          initial={editing === 'new' ? null : editing}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  top: { alignItems: 'flex-end' },
  plus: { fontFamily: fonts.regular, fontSize: 32, lineHeight: 34, paddingHorizontal: 8 },
  hint: { borderRadius: 16, padding: 16, gap: 4 },
  hintTitle: { fontFamily: fonts.bold, fontSize: 18 },
  hintText: { fontFamily: fonts.regular, fontSize: 16 },
  search: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontFamily: fonts.regular,
    fontSize: 18,
  },
  filters: { flexDirection: 'row', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  list: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  empty: { padding: 20, fontFamily: fonts.regular, fontSize: 16 },
  note: { fontFamily: fonts.regular, fontSize: 15, paddingHorizontal: 4 },
});
