import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ModelInfo } from '../../core/transcribe/ModelStore';
import { whisperLanguages } from '../../models/modelCatalog';
import { useServices } from '../../services/ServicesProvider';
import { useTheme } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';

// P6 › Transcription: the model (D17), its language (Whisper only) and the battery rule (D12).
export function TranscriptionSection() {
  const { colors } = useTheme();
  const { models } = useServices();
  const [, rerender] = useState(0);
  const [picking, setPicking] = useState<'model' | 'language' | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => models.subscribe(() => rerender((n) => n + 1)), [models]);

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
      <Pressable
        accessibilityRole="button"
        style={row}
        onPress={() => setPicking(picking === 'model' ? null : 'model')}
      >
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.ink }]}>Model</Text>
          <Text style={{ color: colors.inkMuted }}>{detail(selected)}</Text>
        </View>
        <Text style={{ color: colors.inkMuted }}>{selected.name}</Text>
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

      {selectedState.status === 'missing' || selectedState.status === 'failed' ? (
        <Pressable
          accessibilityRole="button"
          style={[styles.button, { backgroundColor: colors.signal }]}
          onPress={() => download(selected.id)}
        >
          <Text style={{ color: colors.signalInk }}>Download model</Text>
        </Pressable>
      ) : null}
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}

      {picking === 'model'
        ? catalog.map((model) => (
            <Pressable
              key={model.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: model.id === selected.id }}
              style={row}
              onPress={() => {
                void models.select(model.id);
                setPicking(null);
              }}
            >
              <View style={styles.grow}>
                <Text style={[styles.title, { color: colors.ink }]}>{model.name}</Text>
                <Text style={{ color: colors.inkMuted }}>{detail(model)}</Text>
              </View>
            </Pressable>
          ))
        : null}

      {multilingual ? (
        <Pressable
          accessibilityRole="button"
          style={row}
          onPress={() => setPicking(picking === 'language' ? null : 'language')}
        >
          <Text style={[styles.title, styles.grow, { color: colors.ink }]}>Language</Text>
          <Text style={{ color: colors.inkMuted }}>{languageName}</Text>
        </Pressable>
      ) : null}
      {multilingual && picking === 'language'
        ? whisperLanguages.map((l) => (
            <Pressable
              key={l.code}
              accessibilityRole="radio"
              accessibilityState={{ selected: l.code === language }}
              style={row}
              onPress={() => {
                void models.setLanguage(l.code);
                setPicking(null);
              }}
            >
              <Text style={{ color: colors.ink }}>{l.name}</Text>
            </Pressable>
          ))
        : null}

      <View style={[row, styles.last]}>
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.ink }]}>When to transcribe</Text>
          <Text style={{ color: colors.inkMuted }}>Pauses below 20% battery unless charging</Text>
        </View>
        <Text style={{ color: colors.inkMuted }}>Right away</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: 12, overflow: 'hidden', gap: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 12,
    borderBottomWidth: 1,
  },
  last: { borderBottomWidth: 0 },
  grow: { flex: 1 },
  title: { fontWeight: '700', fontSize: 16 },
  track: { height: 6, marginHorizontal: 16, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6 },
  button: { margin: 16, padding: 12, borderRadius: 10, alignItems: 'center' },
});
