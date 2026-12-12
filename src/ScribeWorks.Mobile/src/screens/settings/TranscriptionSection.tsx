import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { StoredVocabulary } from '../../core/vocabulary/types';
import type { ModelInfo, ModelStore } from '../../core/transcribe/ModelStore';
import { whisperLanguages } from '../../models/modelCatalog';
import { useServices } from '../../services/ServicesProvider';
import {
  Button,
  chromeText,
  ProgressBar,
  radius,
  SettingsRow,
  space,
  Tappable,
  Toggle,
  type,
  useTheme,
  useToast,
} from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';
import { VoiceProfileRow } from '../voice/VoiceProfileRow';
import { OptionSheet } from './OptionSheet';
import { syncedLabel } from './syncedLabel';

// A small text action at the end of a row (Get, Cancel, Try again).
function TextAction({
  label,
  text,
  onPress,
  tone,
}: {
  label: string;
  text: string;
  onPress: () => void;
  tone: 'signal' | 'muted';
}) {
  const { colors } = useTheme();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      haptic="selection"
      onPress={onPress}
    >
      <Text
        {...chromeText}
        style={[
          type.small,
          { color: tone === 'signal' ? colors.signalText : colors.inkMuted },
          styles.action,
        ]}
      >
        {text}
      </Text>
    </Tappable>
  );
}

// P6 › Transcription: the model (D17), its language (Whisper only) and the battery rule (D12).
export function TranscriptionSection() {
  const { colors } = useTheme();
  const { models, vocabularyStore, speakerModels, speakerSettings } = useServices();
  const router = useRouter();
  const toast = useToast();
  const [vocabulary, setVocabulary] = useState<StoredVocabulary | null>(null);
  const [, rerender] = useState(0);
  const [picking, setPicking] = useState<'model' | 'language' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [speakerError, setSpeakerError] = useState<string | null>(null);
  useEffect(() => models.subscribe(() => rerender((n) => n + 1)), [models]);
  useEffect(() => speakerModels.subscribe(() => rerender((n) => n + 1)), [speakerModels]);
  useEffect(() => speakerSettings.subscribe(() => rerender((n) => n + 1)), [speakerSettings]);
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

  const speakerModel = speakerModels.catalog()[0];
  const speakerState = speakerModels.state(speakerModel.id);
  const findOnPhone = speakerSettings.get().onPhone;

  const run = (store: ModelStore, id: string, fail: (message: string | null) => void): void => {
    fail(null);
    store
      .ensure(id, () => undefined, new AbortController().signal)
      .catch((e: unknown) => {
        if (!(e instanceof Error && e.name === 'AbortError')) {
          fail(e instanceof Error ? e.message : 'The download failed');
        }
      });
  };

  // The speaker models come with the transcription model (D17).
  const download = (id: string) => {
    run(models, id, setError);
    const speakers = speakerModels.state(speakerModel.id).status;
    if (speakers === 'missing' || speakers === 'failed') {
      run(speakerModels, speakerModel.id, setSpeakerError);
    }
  };

  const speakerDetail = () => {
    const size = speakerModel.sizeLabel;
    if (speakerState.status === 'ready') return `On this phone · ${size}`;
    if (speakerState.status === 'downloading') {
      return `Downloading ${Math.round(speakerState.progress * 100)}% of ${size}`;
    }
    if (speakerState.status === 'failed') return `Download failed · ${size}`;
    return `Not downloaded · ${size} · Your server finds speakers until it's here`;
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

  const hairline = { borderTopColor: colors.edge, borderTopWidth: 1 };
  const selectedState = models.state(selected.id);
  const saveFailed = () => toast.show("Couldn't save that setting. Try again.", { tone: 'error' });

  return (
    <>
      <View
        style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        testID={settingsSectionTestIds.transcription}
      >
        <SettingsRow
          title="Model"
          description={detail(selected)}
          value={selected.name}
          chevron
          onPress={() => setPicking('model')}
        />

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

        {multilingual ? (
          <View style={hairline}>
            <SettingsRow
              title="Language"
              value={languageName}
              chevron
              onPress={() => setPicking('language')}
            />
          </View>
        ) : null}

        <View style={hairline}>
          <SettingsRow
            title="Find speakers on this phone"
            description="Off: your server finds them"
            right={
              <Toggle
                accessibilityLabel="Find speakers on this phone"
                value={findOnPhone}
                onChange={(onPhone) => speakerSettings.set({ onPhone })}
                onError={saveFailed}
              />
            }
          />
        </View>

        <VoiceProfileRow />

        <View style={hairline} testID="speaker-models-row">
          <SettingsRow
            title="Speaker models"
            description={speakerDetail()}
            right={
              <>
                {speakerState.status === 'ready' ? (
                  <View style={[styles.pill, { backgroundColor: colors.okSoft }]}>
                    <Text {...chromeText} style={[type.caption, { color: colors.ok }]}>
                      Ready
                    </Text>
                  </View>
                ) : null}
                {speakerState.status === 'downloading' ? (
                  <View style={[styles.pill, { backgroundColor: colors.infoSoft }]}>
                    <Text {...chromeText} style={[type.caption, { color: colors.info }]}>
                      {Math.round(speakerState.progress * 100)}%
                    </Text>
                  </View>
                ) : null}
                {speakerState.status === 'downloading' ? (
                  <TextAction
                    label="Cancel speaker models download"
                    text="Cancel"
                    tone="muted"
                    onPress={() => speakerModels.cancel(speakerModel.id)}
                  />
                ) : null}
                {speakerState.status === 'missing' || speakerState.status === 'failed' ? (
                  <TextAction
                    label="Download speaker models"
                    text={speakerState.status === 'failed' ? 'Try again' : 'Get'}
                    tone="signal"
                    onPress={() => run(speakerModels, speakerModel.id, setSpeakerError)}
                  />
                ) : null}
              </>
            }
          />
        </View>
        {speakerState.status === 'downloading' ? (
          <View
            style={styles.progress}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel="Speaker models download"
            accessibilityValue={{ min: 0, max: 100, now: Math.round(speakerState.progress * 100) }}
          >
            <ProgressBar value={speakerState.progress} tone="info" />
          </View>
        ) : null}
        {speakerError ? (
          <Text style={[type.small, styles.error, { color: colors.danger }]}>{speakerError}</Text>
        ) : null}

        <View style={hairline}>
          <SettingsRow
            title="Vocabulary"
            description={
              vocabulary
                ? `Applied by server clean-up · synced ${syncedLabel(vocabulary.syncedAt)}`
                : 'Not synced yet'
            }
            value={vocabulary ? `${vocabulary.counts.all} words` : undefined}
            chevron
            onPress={() => router.push('/vocabulary')}
          />
        </View>

        <View style={hairline}>
          <SettingsRow
            title="When to transcribe"
            description="Pauses below 20% battery unless charging"
            value="Right away"
          />
        </View>
      </View>

      <OptionSheet
        open={picking === 'model'}
        title="Model"
        selectedKey={selected.id}
        options={catalog.map((model) => ({
          key: model.id,
          label: model.name,
          detail: detail(model),
        }))}
        onClose={() => setPicking(null)}
        onPick={(id) => void models.select(id)}
      />
      {multilingual ? (
        <OptionSheet
          open={picking === 'language'}
          title="Language"
          selectedKey={language}
          options={whisperLanguages.map((l) => ({ key: l.code, label: l.name }))}
          onClose={() => setPicking(null)}
          onPick={(code) => void models.setLanguage(code)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  pill: { borderRadius: radius.pill, paddingHorizontal: space.m, paddingVertical: space.xs },
  progress: { paddingHorizontal: space.l, paddingBottom: space.s },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingBottom: space.m,
  },
  action: { paddingVertical: space.s },
  error: { paddingHorizontal: space.l, paddingBottom: space.m },
});
