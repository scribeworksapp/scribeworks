import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useServices } from '../../../services/ServicesProvider';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import { sectionTestId, type SearchEntry, type SectionModule } from '../../../settings/types';
import {
  chromeText,
  ProgressBar,
  radius,
  SettingsRow,
  space,
  Toggle,
  type,
  useTheme,
  useToast,
} from '../../../theme';
import { VoiceProfileRow } from '../../voice/VoiceProfileRow';
import { downloadedOf, downloadedOfWidest } from './downloadedOf';
import { runDownload, TextAction } from './modelControls';

function useSpeakerSettings() {
  const { speakerSettings } = useServices();
  const [, rerender] = useState(0);
  useEffect(() => speakerSettings.subscribe(() => rerender((n) => n + 1)), [speakerSettings]);
  return speakerSettings;
}

function useUploadSettings() {
  const { uploadSettings } = useServices();
  const [, rerender] = useState(0);
  useEffect(() => uploadSettings.subscribe(() => rerender((n) => n + 1)), [uploadSettings]);
  return uploadSettings;
}

function FindSpeakersRow() {
  const speakerSettings = useSpeakerSettings();
  const uploadSettings = useUploadSettings();
  const toast = useToast();
  // The server finds speakers from the uploaded audio, so with both off nobody does.
  const nobody = !speakerSettings.get().onPhone && !uploadSettings.get().uploadAudio;
  return (
    <SettingsRow
      title="Find speakers on this phone"
      description={
        nobody ? 'Your server needs Upload audio, which is off' : 'Off: your server finds them'
      }
      right={
        <Toggle
          accessibilityLabel="Find speakers on this phone"
          value={speakerSettings.get().onPhone}
          onChange={(onPhone) => speakerSettings.set({ onPhone })}
          onError={() => toast.show("Couldn't save that setting. Try again.", { tone: 'error' })}
        />
      }
    />
  );
}

// Settings › Speakers & voice: finding speakers on the phone, the voice profile and the speaker models.
export function SpeakersSection() {
  const { colors } = useTheme();
  const { speakerModels } = useServices();
  const [, rerender] = useState(0);
  const [speakerError, setSpeakerError] = useState<string | null>(null);
  useEffect(() => speakerModels.subscribe(() => rerender((n) => n + 1)), [speakerModels]);

  const speakerModel = speakerModels.catalog()[0];
  const speakerState = speakerModels.state(speakerModel.id);

  const speakerDetail = () => {
    const size = speakerModel.sizeLabel;
    if (speakerState.status === 'ready') return `On this phone · ${size}`;
    if (speakerState.status === 'downloading') return downloadedOf(size, speakerState.progress);
    if (speakerState.status === 'failed') return `Download failed · ${size}`;
    return `Not downloaded · ${size} · Your server finds speakers until it's here`;
  };

  const hairline = { borderTopColor: colors.edge, borderTopWidth: 1, paddingBottom: space.s };

  return (
    <View
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID={sectionTestId('speakers')}
    >
      <SettingsAnchor rowId="speakers.find-on-phone">
        <FindSpeakersRow />
      </SettingsAnchor>

      <SettingsAnchor rowId="speakers.voice-profile">
        <VoiceProfileRow />
      </SettingsAnchor>

      <SettingsAnchor rowId="speakers.speaker-models">
        <View style={hairline} testID="speaker-models-row">
          <SettingsRow
            title="Speaker models"
            description={speakerDetail()}
            descriptionWidest={
              speakerState.status === 'downloading'
                ? downloadedOfWidest(speakerModel.sizeLabel)
                : undefined
            }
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
                  <View testID="speaker-models-cancel">
                    <TextAction
                      label="Cancel speaker models download"
                      text="Cancel"
                      tone="muted"
                      onPress={() => speakerModels.cancel(speakerModel.id)}
                    />
                  </View>
                ) : null}
                {speakerState.status === 'missing' || speakerState.status === 'failed' ? (
                  <TextAction
                    label="Download speaker models"
                    text={speakerState.status === 'failed' ? 'Try again' : 'Get'}
                    tone="signal"
                    onPress={() => runDownload(speakerModels, speakerModel.id, setSpeakerError)}
                  />
                ) : null}
              </>
            }
          />
          {speakerState.status === 'downloading' ? (
            <View
              style={styles.progress}
              testID="speaker-models-progress"
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel="Speaker models download"
              accessibilityValue={{
                min: 0,
                max: 100,
                now: Math.round(speakerState.progress * 100),
              }}
            >
              <ProgressBar value={speakerState.progress} tone="info" />
            </View>
          ) : null}
        </View>
      </SettingsAnchor>
      {speakerError ? (
        <Text style={[type.small, styles.error, { color: colors.danger }]}>{speakerError}</Text>
      ) : null}
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'speakers.find-on-phone',
    title: 'Find speakers on this phone',
    description: 'Off: your server finds them',
    keywords: ['diarization', 'who spoke', 'speaker'],
    Row: FindSpeakersRow,
  },
  {
    rowId: 'speakers.voice-profile',
    title: 'Voice profile',
    description: 'Labels you as You in your recordings',
    keywords: ['voice', 'enrol', 'you'],
  },
  {
    rowId: 'speakers.speaker-models',
    title: 'Speaker models',
    description: 'The models that find speakers on this phone',
    keywords: ['download', 'diarization'],
  },
];

export const section: SectionModule = { Component: SpeakersSection, search };

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  pill: { borderRadius: radius.pill, paddingHorizontal: space.m, paddingVertical: space.xs },
  // In the space under the row, which every state has: clear of the row's text.
  progress: { position: 'absolute', left: space.l, right: space.l, bottom: space.xs },
  error: { paddingHorizontal: space.l, paddingBottom: space.m },
});
