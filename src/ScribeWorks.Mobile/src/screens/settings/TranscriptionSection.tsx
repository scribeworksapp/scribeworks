import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { StoredVocabulary } from '../../core/vocabulary/types';
import type { ModelInfo } from '../../core/transcribe/ModelStore';
import { whisperLanguages } from '../../models/modelCatalog';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';
import { OptionSheet } from './OptionSheet';
import { syncedLabel } from './syncedLabel';

// P6 › Transcription: the model (D17), its language (Whisper only) and the battery rule (D12).
export function TranscriptionSection() {
  const { colors } = useTheme();
  const { models, vocabularyStore } = useServices();
  const router = useRouter();
  const [vocabulary, setVocabulary] = useState<StoredVocabulary | null>(null);
  const [, rerender] = useState(0);
  const [picking, setPicking] = useState<'model' | 'language' | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => models.subscribe(() => rerender((n) => n + 1)), [models]);
  useEffect(() => {
    let live = true;
    void vocabularyStore.load().then((v) => live && setVocabulary(v));
    return () => {
      live = false;
    };
  }, [vocabularyStore]);

  const catalog = models.catalog();
  const selected = catalog.find((m) => m.id === models.selectedId()) ?? catalog[0];
  const multilingual = selected.languages === 'multi';
  const language = models.language();
  const languageName = whisperLanguages.find((l) => l.code === language)?.name ?? language;

  const download = (id: string) => {
    setError(null);
    models
      .ensure(id, () => undefined, new AbortController().signal)
      .catch((e: unknown) => {
        if (!(e instanceof Error && e.name === 'AbortError')) {
          setError(e instanceof Error ? e.message : 'The download failed');
        }
      });
  };

  const detail = (model: ModelInfo) => {
    const state = models.state(model.id);
    const kind = model.languages === 'multi' ? 'multilingual' : 'English';
    if (state.status === 'ready') return `On this phone · ${model.sizeLabel} · ${kind}`;
    if (state.status === 'downloading') {
      return `Downloading ${Math.round(state.progress * 100)}% of ${model.sizeLabel}`;
    }
    if (state.status === 'failed') return `Download failed · ${model.sizeLabel} · ${kind}`;
    return `Not downloaded · ${model.sizeLabel} · ${kind}`;
  };

  const row = [styles.row, { borderColor: colors.edge }];
  const selectedState = models.state(selected.id);

  return (
    <View
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID={settingsSectionTestIds.transcription}
    >
      <Pressable accessibilityRole="button" style={row} onPress={() => setPicking('model')}>
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.ink }]}>Model</Text>
          <Text style={[styles.desc, { color: colors.inkMuted }]}>{detail(selected)}</Text>
        </View>
        <Text style={[styles.value, { color: colors.inkMuted }]}>{selected.name}</Text>
        <Icon name="forward" color={colors.inkMuted} size={22} />
      </Pressable>

      {selectedState.status === 'downloading' ? (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(selectedState.progress * 100) }}
          style={[styles.track, { backgroundColor: colors.edge }]}
        >
          <View
            style={[
              styles.fill,
              { backgroundColor: colors.signal, width: `${selectedState.progress * 100}%` },
            ]}
          />
        </View>
      ) : null}

      {selectedState.status === 'downloading' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel download"
          style={[styles.cancel, { borderColor: colors.edgeStrong }]}
          onPress={() => models.cancel(selected.id)}
        >
          <Text style={{ color: colors.inkMuted, fontFamily: fonts.semibold }}>Cancel</Text>
        </Pressable>
      ) : null}

      {selectedState.status === 'missing' || selectedState.status === 'failed' ? (
        <Pressable
          accessibilityRole="button"
          style={[styles.button, { backgroundColor: colors.signal }]}
          onPress={() => download(selected.id)}
        >
          <Text style={{ color: colors.signalInk, fontFamily: fonts.semibold }}>
            Download model
          </Text>
        </Pressable>
      ) : null}
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}

      {picking === 'model' ? (
        <OptionSheet
          title="Model"
          selectedKey={selected.id}
          options={catalog.map((model) => ({
            key: model.id,
            label: model.name,
            detail: detail(model),
          }))}
          onClose={() => setPicking(null)}
          onPick={(id) => {
            void models.select(id);
            setPicking(null);
          }}
        />
      ) : null}

      {multilingual ? (
        <Pressable accessibilityRole="button" style={row} onPress={() => setPicking('language')}>
          <Text style={[styles.title, styles.grow, { color: colors.ink }]}>Language</Text>
          <Text style={[styles.value, { color: colors.inkMuted }]}>{languageName}</Text>
          <Icon name="forward" color={colors.inkMuted} size={22} />
        </Pressable>
      ) : null}
      {multilingual && picking === 'language' ? (
        <OptionSheet
          title="Language"
          selectedKey={language}
          options={whisperLanguages.map((l) => ({ key: l.code, label: l.name }))}
          onClose={() => setPicking(null)}
          onPick={(code) => {
            void models.setLanguage(code);
            setPicking(null);
          }}
        />
      ) : null}

      <Pressable accessibilityRole="button" style={row} onPress={() => router.push('/vocabulary')}>
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.ink }]}>Vocabulary</Text>
          <Text style={[styles.desc, { color: colors.inkMuted }]}>
            {vocabulary
              ? `Applied by server clean-up · synced ${syncedLabel(vocabulary.syncedAt)}`
              : 'Not synced yet'}
          </Text>
        </View>
        <Text style={[styles.value, { color: colors.inkMuted }]}>
          {vocabulary ? `${vocabulary.counts.all} words` : ''}
        </Text>
        <Icon name="forward" color={colors.inkMuted} size={22} />
      </Pressable>

      <View style={[row, styles.last]}>
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.ink }]}>When to transcribe</Text>
          <Text style={[styles.desc, { color: colors.inkMuted }]}>
            Pauses below 20% battery unless charging
          </Text>
        </View>
        <Text style={[styles.value, { color: colors.inkMuted }]}>Right away</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: 20, overflow: 'hidden', gap: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
    gap: 12,
    borderBottomWidth: 1,
  },
  last: { borderBottomWidth: 0 },
  grow: { flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  desc: { fontFamily: fonts.regular, fontSize: 16 },
  value: { fontFamily: fonts.regular, fontSize: 16 },
  track: { height: 6, marginHorizontal: 16, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6 },
  cancel: {
    alignSelf: 'flex-start',
    margin: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: 10,
  },
  button: { margin: 16, padding: 12, borderRadius: 10, alignItems: 'center' },
});
