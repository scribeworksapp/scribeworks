import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ModelInfo, ModelState } from '../../../core/transcribe/ModelStore';
import { useServices } from '../../../services/ServicesProvider';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule, SectionProps } from '../../../settings/types';
import { isBestFit, modelCoverage } from '../../../setup/bestModel';
import {
  Button,
  chromeText,
  fonts,
  ProgressBar,
  radius,
  SettingsRow,
  space,
  Tappable,
  type,
  useTheme,
} from '../../../theme';
import { settingsSectionTestIds } from '../../screenTestIds';
import { OptionSheet } from '../OptionSheet';
import { runDownload, TextAction, useModelStore } from './modelControls';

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

function Pill({ text, tone }: { text: string; tone: 'ok' | 'info' | 'danger' | 'wait' }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: colors[`${tone}Soft` as const] }]}>
      <Text {...chromeText} style={[type.small, styles.pillText, { color: colors[tone] }]}>
        {text}
      </Text>
    </View>
  );
}

function statePill(state: ModelState): { text: string; tone: 'ok' | 'info' | 'danger' | 'wait' } {
  if (state.status === 'ready') return { text: 'Ready', tone: 'ok' };
  if (state.status === 'downloading') {
    return { text: `Downloading ${Math.round(state.progress * 100)}%`, tone: 'info' };
  }
  if (state.status === 'failed') return { text: 'Download failed', tone: 'danger' };
  return { text: 'Not downloaded', tone: 'wait' };
}

// P2's radio list: one row per model with its size and what it covers. A model the language rules out is greyed.
function ModelRadioList() {
  const { colors } = useTheme();
  const models = useModelStore();
  const catalog = models.catalog();
  const selectedId = models.selectedId();
  const language = models.language();
  return (
    <View
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID={settingsSectionTestIds.transcription}
      accessibilityRole="radiogroup"
    >
      {catalog.map((model, i) => {
        const { covers, disabled } = modelCoverage(model, language);
        const selected = model.id === selectedId;
        return (
          <Tappable
            key={model.id}
            shape="row"
            accessibilityRole="radio"
            accessibilityLabel={model.name}
            accessibilityState={{ selected, disabled }}
            haptic="selection"
            disabled={disabled}
            onPress={() => void models.select(model.id)}
            style={[
              styles.radioRow,
              i > 0 ? { borderTopWidth: 1, borderColor: colors.edge } : null,
            ]}
          >
            <View style={[styles.radio, { borderColor: selected ? colors.signal : colors.edge }]}>
              {selected ? <View style={[styles.dot, { backgroundColor: colors.signal }]} /> : null}
            </View>
            <View style={styles.radioText}>
              <View style={styles.nameLine}>
                <Text
                  {...chromeText}
                  style={[type.body, { color: colors.ink, fontFamily: fonts.bold }]}
                >
                  {model.name}
                </Text>
                {isBestFit(model) ? <Pill text="Best fit" tone="ok" /> : null}
              </View>
              <Text style={[type.small, { color: colors.inkMuted }]}>{covers}</Text>
            </View>
            <Text style={[type.small, { color: colors.inkMuted }]}>{model.sizeLabel}</Text>
          </Tappable>
        );
      })}
    </View>
  );
}

// Settings › Speech model: one row with the model and its state, and the download under it (G2). A wizard step draws
// the radio list instead (P2) and has no download button: the step's own switch starts it.
export function SpeechModelSection({ step }: SectionProps) {
  if (step) return <ModelRadioList />;
  return <ModelRow />;
}

function ModelRow() {
  const { colors } = useTheme();
  const models = useModelStore();
  const { download, error, speakerError } = useModelDownload();
  const [picking, setPicking] = useState(false);

  const catalog = models.catalog();
  const selected = catalog.find((m) => m.id === models.selectedId()) ?? catalog[0];

  const detail = (model: ModelInfo) => {
    const state = models.state(model.id);
    const kind = lowerFirst(modelCoverage(model, models.language()).covers);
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
            title={selected.name}
            description={detail(selected)}
            wrapDescription
            right={<Pill {...statePill(selectedState)} />}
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

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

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
  pill: { paddingHorizontal: 7, paddingVertical: space.xs / 2, borderRadius: radius.pill },
  pillText: { fontFamily: fonts.bold },
  radioRow: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
  },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  radioText: { flex: 1 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.s, flexWrap: 'wrap' },
});
