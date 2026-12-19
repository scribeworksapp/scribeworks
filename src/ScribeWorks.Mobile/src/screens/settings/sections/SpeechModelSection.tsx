import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { languageName } from '../../../core/languages/languages';
import type { ModelInfo } from '../../../core/transcribe/ModelStore';
import { useServerTranscription } from '../../../serverTranscription/useServerTranscription';
import { useServices } from '../../../services/ServicesProvider';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule, SectionProps } from '../../../settings/types';
import { Button, ProgressBar, radius, SettingsRow, space, type, useTheme } from '../../../theme';
import { settingsSectionTestIds } from '../../screenTestIds';
import { downloadedOf, downloadedOfWidest } from './downloadedOf';
import { runDownload, TextAction, useModelStore } from './modelControls';
import { MissingDefaultNotice } from './models/MissingDefaultNotice';
import { Pill, statePill } from './models/ModelPill';
import { ModelRadioList } from './models/ModelRadioList';
import { ModelSheet } from './models/ModelSheet';
import { SuggestionRow } from './models/SuggestionRow';
import { useModelChoices } from './models/useModelChoices';

// Starts a model download; the speaker models come with the transcription model (D17).
export function useModelDownload() {
  const { speakerModels } = useServices();
  const models = useModelStore();
  const [error, setError] = useState<string | null>(null);
  const [speakerError, setSpeakerError] = useState<string | null>(null);
  const speakerModel = speakerModels.catalog()[0];
  const download = (id: string) => {
    runDownload(models, id, setError);
    const speakers = speakerModels.state(speakerModel.id).status;
    if (speakers === 'missing' || speakers === 'failed') {
      runDownload(speakerModels, speakerModel.id, setSpeakerError);
    }
  };
  return { download, error, speakerError };
}

// Settings › Speech model: one row with the model and its state, and the download under it (G2). A wizard step draws
// the radio list instead (P2) and has no download button: the step's own switch starts it.
export function SpeechModelSection({ step }: SectionProps) {
  if (step) return <ModelRadioList />;
  return <ModelRow />;
}

function ModelRow() {
  const { colors } = useTheme();
  const { download, error, speakerError } = useModelDownload();
  const [picking, setPicking] = useState(false);
  const { models, selected, suggested, missing, firstFit } = useModelChoices();
  const { inEffect: serverInEffect } = useServerTranscription();

  const detail = (model: ModelInfo) => {
    const state = models.state(model.id);
    // The pill says where the model is, so the line never repeats it: the size and what it covers, on one line. While
    // it downloads the line is the bytes done, which shows the live value once.
    if (state.status === 'downloading') return downloadedOf(model.sizeLabel, state.progress);
    // A model with one language says so (M7), even when that isn't the default language.
    const kind =
      model.languages.length === 1 ? `${languageName(model.languages[0])} only` : 'many languages';
    return `${model.sizeLabel} · ${kind}`;
  };

  const selectedState = models.state(selected.id);
  const pill = statePill(selectedState);
  // While the server transcribes new recordings this model only serves Transcribe on this phone. A download still shows its
  // progress.
  const phoneOnly = serverInEffect && selectedState.status !== 'downloading';
  const title = phoneOnly ? `On this phone: ${selected.name}` : selected.name;
  const description = phoneOnly
    ? 'Used only when you choose Transcribe on this phone'
    : detail(selected);

  return (
    <View style={styles.stack}>
      <View
        style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        testID={settingsSectionTestIds.transcription}
      >
        <SettingsAnchor rowId="speech-model.model">
          <SettingsRow
            title={title}
            description={description}
            wrapDescription={phoneOnly}
            descriptionWidest={
              selectedState.status === 'downloading'
                ? downloadedOfWidest(selected.sizeLabel)
                : undefined
            }
            accessibilityLabel={`${title}, ${pill.text}, ${description}`}
            testID="speech-model-row"
            right={<Pill {...pill} />}
            chevron
            onPress={() => setPicking(true)}
          />
        </SettingsAnchor>

        {suggested && !serverInEffect ? (
          <SuggestionRow choice={suggested} onSee={() => setPicking(true)} />
        ) : null}

        <View style={styles.actions} testID="speech-model-actions">
          {selectedState.status === 'downloading' ? (
            <View
              style={styles.progress}
              testID="speech-model-progress"
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel="Model download"
              accessibilityValue={{
                min: 0,
                max: 100,
                now: Math.round(selectedState.progress * 100),
              }}
            >
              <ProgressBar value={selectedState.progress} />
            </View>
          ) : null}
          {selectedState.status === 'ready' ? (
            <View style={styles.quiet}>
              <Button
                variant="quiet"
                size="small"
                label="Change model"
                onPress={() => setPicking(true)}
              />
            </View>
          ) : (
            <Button
              // Nobody needs it while the server transcribes, so it isn't pushed.
              variant={phoneOnly ? 'quiet' : 'primary'}
              size="small"
              label="Download model"
              busyLabel="Downloading…"
              busy={selectedState.status === 'downloading'}
              onPress={() => download(selected.id)}
            />
          )}
          {selectedState.status === 'downloading' ? (
            <TextAction
              label="Cancel download"
              text="Cancel"
              tone="muted"
              tight
              onPress={() => models.cancel(selected.id)}
            />
          ) : null}
        </View>
        {error ? (
          <Text style={[type.small, styles.error, { color: colors.danger }]}>{error}</Text>
        ) : null}
        {speakerError ? (
          <Text style={[type.small, styles.error, { color: colors.danger }]}>{speakerError}</Text>
        ) : null}
      </View>

      {missing && !serverInEffect ? (
        <MissingDefaultNotice
          model={selected}
          missing={missing}
          use={firstFit}
          onUse={(id) => void models.select(id)}
        />
      ) : null}

      <ModelSheet open={picking} onClose={() => setPicking(false)} />
    </View>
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
  // In the gap above the buttons, which every state has: clear of the text above and of the buttons below.
  progress: { position: 'absolute', left: space.l, right: space.l, top: 6 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingTop: space.l,
    paddingBottom: space.m,
  },
  // The quiet button has no edge: its text lines up with the card's other text, by taking back its own side padding.
  quiet: { marginLeft: -12 },
  error: { paddingHorizontal: space.l, paddingBottom: space.m },
  stack: { gap: space.m },
});
