import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ModelInfo } from '../../../core/transcribe/ModelStore';
import { useServices } from '../../../services/ServicesProvider';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule } from '../../../settings/types';
import { Button, ProgressBar, radius, SettingsRow, space, type, useTheme } from '../../../theme';
import { settingsSectionTestIds } from '../../screenTestIds';
import { OptionSheet } from '../OptionSheet';
import { runDownload, TextAction, useModelStore } from './modelControls';

// Settings › Speech model: the model (D17), its download and the speaker models that come with it.
export function SpeechModelSection() {
  const { colors } = useTheme();
  const { speakerModels } = useServices();
  const models = useModelStore();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speakerError, setSpeakerError] = useState<string | null>(null);

  const catalog = models.catalog();
  const selected = catalog.find((m) => m.id === models.selectedId()) ?? catalog[0];
  const speakerModel = speakerModels.catalog()[0];

  // The speaker models come with the transcription model (D17).
  const download = (id: string) => {
    runDownload(models, id, setError);
    const speakers = speakerModels.state(speakerModel.id).status;
    if (speakers === 'missing' || speakers === 'failed') {
      runDownload(speakerModels, speakerModel.id, setSpeakerError);
    }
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

  const selectedState = models.state(selected.id);

  return (
    <>
      <View
        style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        testID={settingsSectionTestIds.transcription}
      >
        <SettingsAnchor rowId="speech-model.model">
          <SettingsRow
            title="Model"
            description={detail(selected)}
            value={selected.name}
            chevron
            onPress={() => setPicking(true)}
          />
        </SettingsAnchor>

        {selectedState.status === 'downloading' ? (
          <View
            style={styles.progress}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel="Model download"
            accessibilityValue={{ min: 0, max: 100, now: Math.round(selectedState.progress * 100) }}
          >
            <ProgressBar value={selectedState.progress} />
          </View>
        ) : null}

        {selectedState.status !== 'ready' ? (
          <View style={styles.actions}>
            <Button
              variant="primary"
              size="small"
              label="Download model"
              busyLabel="Downloading…"
              busy={selectedState.status === 'downloading'}
              onPress={() => download(selected.id)}
            />
            {selectedState.status === 'downloading' ? (
              <TextAction
                label="Cancel download"
                text="Cancel"
                tone="muted"
                onPress={() => models.cancel(selected.id)}
              />
            ) : null}
          </View>
        ) : null}
        {error ? (
          <Text style={[type.small, styles.error, { color: colors.danger }]}>{error}</Text>
        ) : null}
        {speakerError ? (
          <Text style={[type.small, styles.error, { color: colors.danger }]}>{speakerError}</Text>
        ) : null}
      </View>

      <OptionSheet
        open={picking}
        title="Model"
        selectedKey={selected.id}
        options={catalog.map((model) => ({
          key: model.id,
          label: model.name,
          detail: detail(model),
        }))}
        onClose={() => setPicking(false)}
        onPick={(id) => void models.select(id)}
      />
    </>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'speech-model.model',
    title: 'Model',
    description: 'The speech model that transcribes on this phone',
    keywords: ['whisper', 'parakeet', 'download', 'speech', 'transcription', 'offline'],
  },
];

export const section: SectionModule = { Component: SpeechModelSection, search };

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  progress: { paddingHorizontal: space.l, paddingBottom: space.s },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingBottom: space.m,
  },
  error: { paddingHorizontal: space.l, paddingBottom: space.m },
});
